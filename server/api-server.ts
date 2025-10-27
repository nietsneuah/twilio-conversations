/**
 * Multi-Tenant API Server for Twilio Conversations
 * Provides FileMaker-friendly REST endpoints with tenant isolation
 */

import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Client, Conversation } from '@twilio/conversations';
import { AccessToken } from 'twilio';
const { ConversationsGrant } = AccessToken;

import {
  TenantRequest,
  tenantResolutionMiddleware,
  tenantAuthMiddleware,
  tenantCorsMiddleware,
  tenantRateLimitMiddleware,
  requireFeature,
  auditLogMiddleware,
  getTenantContext,
} from './middleware/tenant-middleware';
import { TenantConfig, TenantRegistry, EXAMPLE_TENANTS } from '../multi-tenant-config';

const app: Express = express();
const PORT = process.env.PORT || 3001;

// Global middleware
app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Initialize tenant registry
TenantRegistry.initialize().then(() => {
  console.log('Tenant registry initialized');

  // Register example tenants
  EXAMPLE_TENANTS.forEach((tenant) => {
    TenantRegistry.registerTenant(tenant);
  });
});

/**
 * Tenant Client Manager
 * Manages Twilio Client instances per tenant
 */
class TenantClientManager {
  private static clients: Map<string, Client> = new Map();

  static async getClient(tenant: TenantConfig, userIdentity: string): Promise<Client> {
    const cacheKey = `${tenant.tenantId}:${userIdentity}`;

    if (this.clients.has(cacheKey)) {
      return this.clients.get(cacheKey)!;
    }

    // Generate access token for user
    const token = this.generateAccessToken(tenant, userIdentity);

    // Create client
    const client = new Client(token);

    // Cache client
    this.clients.set(cacheKey, client);

    return client;
  }

  static generateAccessToken(tenant: TenantConfig, identity: string): string {
    const token = new AccessToken(
      tenant.twilioAccountSid,
      tenant.twilioApiKey,
      tenant.twilioApiSecret
    );

    token.identity = identity;

    const conversationsGrant = new ConversationsGrant({
      serviceSid: tenant.twilioConversationsServiceSid,
    });

    token.addGrant(conversationsGrant);

    return token.toJwt();
  }

  static clearClient(tenantId: string, userIdentity: string): void {
    const cacheKey = `${tenantId}:${userIdentity}`;
    this.clients.delete(cacheKey);
  }
}

// ============================================================================
// PUBLIC ROUTES (No Authentication Required)
// ============================================================================

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
  });
});

/**
 * Get tenant configuration (public info only)
 */
app.get('/api/tenant/info', tenantResolutionMiddleware, getTenantContext);

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

/**
 * Login endpoint - Returns JWT token
 * POST /api/auth/login
 * Body: { identity: string, password: string }
 */
app.post(
  '/api/auth/login',
  tenantResolutionMiddleware,
  tenantCorsMiddleware,
  async (req: TenantRequest, res) => {
    try {
      const { identity, password } = req.body;

      if (!identity || !password) {
        res.status(400).json({ error: 'Identity and password required' });
        return;
      }

      // Validate credentials with FileMaker or your auth system
      // For demo, we'll accept any non-empty credentials
      const isValid = await validateUserCredentials(
        req.tenant!,
        identity,
        password
      );

      if (!isValid) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      // Generate Twilio access token
      const twilioToken = TenantClientManager.generateAccessToken(
        req.tenant!,
        identity
      );

      // Generate JWT for API authentication
      const jwt = require('jsonwebtoken');
      const apiToken = jwt.sign(
        {
          identity,
          tenantId: req.tenant!.tenantId,
          userId: identity, // In production, use actual user ID
        },
        `${req.tenant!.twilioApiSecret}_jwt_secret`,
        { expiresIn: '24h' }
      );

      res.json({
        success: true,
        identity,
        tenantId: req.tenant!.tenantId,
        twilioToken,
        apiToken,
        expiresIn: 86400, // 24 hours
      });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Login failed' });
    }
  }
);

/**
 * Refresh token endpoint
 */
app.post(
  '/api/auth/refresh',
  tenantResolutionMiddleware,
  tenantAuthMiddleware,
  async (req: TenantRequest, res) => {
    try {
      const twilioToken = TenantClientManager.generateAccessToken(
        req.tenant!,
        req.userIdentity!
      );

      res.json({
        success: true,
        twilioToken,
      });
    } catch (error) {
      console.error('Token refresh error:', error);
      res.status(500).json({ error: 'Token refresh failed' });
    }
  }
);

// ============================================================================
// PROTECTED ROUTES (Authentication Required)
// ============================================================================

// Apply middleware to all protected routes
app.use('/api/conversations', tenantResolutionMiddleware);
app.use('/api/conversations', tenantCorsMiddleware);
app.use('/api/conversations', tenantAuthMiddleware);
app.use('/api/conversations', tenantRateLimitMiddleware(100, 60000));
app.use('/api/conversations', auditLogMiddleware);

/**
 * List all conversations for user
 * GET /api/conversations
 */
app.get('/api/conversations', async (req: TenantRequest, res) => {
  try {
    const client = await TenantClientManager.getClient(
      req.tenant!,
      req.userIdentity!
    );

    const conversations = await client.getSubscribedConversations();

    const conversationList = await Promise.all(
      conversations.items.map(async (convo) => ({
        sid: convo.sid,
        friendlyName: convo.friendlyName || 'Untitled',
        dateCreated: convo.dateCreated,
        dateUpdated: convo.dateUpdated,
        createdBy: convo.createdBy,
        state: convo.state,
        uniqueName: convo.uniqueName,
        attributes: convo.attributes,
        participantsCount: (await convo.getParticipants()).length,
      }))
    );

    res.json({
      success: true,
      conversations: conversationList,
      total: conversationList.length,
    });
  } catch (error) {
    console.error('Get conversations error:', error);
    res.status(500).json({ error: 'Failed to fetch conversations' });
  }
});

/**
 * Create new conversation
 * POST /api/conversations
 * Body: { friendlyName: string, uniqueName?: string, attributes?: object }
 */
app.post('/api/conversations', async (req: TenantRequest, res) => {
  try {
    const { friendlyName, uniqueName, attributes } = req.body;

    if (!friendlyName) {
      res.status(400).json({ error: 'Friendly name is required' });
      return;
    }

    // Check feature limit
    const client = await TenantClientManager.getClient(
      req.tenant!,
      req.userIdentity!
    );

    const existingConvos = await client.getSubscribedConversations();

    if (existingConvos.items.length >= req.tenant!.features.maxConversations) {
      res.status(403).json({
        error: 'Conversation limit reached',
        limit: req.tenant!.features.maxConversations,
      });
      return;
    }

    const conversation = await client.createConversation({
      friendlyName,
      uniqueName,
      attributes: JSON.stringify(attributes || {}),
    });

    await conversation.join();

    res.json({
      success: true,
      conversation: {
        sid: conversation.sid,
        friendlyName: conversation.friendlyName,
        uniqueName: conversation.uniqueName,
        dateCreated: conversation.dateCreated,
      },
    });
  } catch (error) {
    console.error('Create conversation error:', error);
    res.status(500).json({ error: 'Failed to create conversation' });
  }
});

/**
 * Get conversation by SID
 * GET /api/conversations/:sid
 */
app.get('/api/conversations/:sid', async (req: TenantRequest, res) => {
  try {
    const client = await TenantClientManager.getClient(
      req.tenant!,
      req.userIdentity!
    );

    const conversation = await client.getConversationBySid(req.params.sid);
    const participants = await conversation.getParticipants();

    res.json({
      success: true,
      conversation: {
        sid: conversation.sid,
        friendlyName: conversation.friendlyName,
        uniqueName: conversation.uniqueName,
        dateCreated: conversation.dateCreated,
        dateUpdated: conversation.dateUpdated,
        state: conversation.state,
        attributes: conversation.attributes,
        participants: participants.map((p) => ({
          sid: p.sid,
          identity: p.identity,
          type: p.type,
          lastReadMessageIndex: p.lastReadMessageIndex,
        })),
      },
    });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

/**
 * Get messages for conversation
 * GET /api/conversations/:sid/messages?limit=30&order=desc
 */
app.get('/api/conversations/:sid/messages', async (req: TenantRequest, res) => {
  try {
    const client = await TenantClientManager.getClient(
      req.tenant!,
      req.userIdentity!
    );

    const conversation = await client.getConversationBySid(req.params.sid);
    const limit = parseInt(req.query.limit as string) || 30;
    const order = (req.query.order as string) || 'desc';

    const messagePaginator = await conversation.getMessages(limit, undefined, order as 'asc' | 'desc');

    const messages = messagePaginator.items.map((msg) => ({
      sid: msg.sid,
      index: msg.index,
      author: msg.author,
      body: msg.body,
      dateCreated: msg.dateCreated,
      dateUpdated: msg.dateUpdated,
      attributes: msg.attributes,
      media: msg.attachedMedia ? {
        sid: msg.attachedMedia[0]?.sid,
        contentType: msg.attachedMedia[0]?.contentType,
        size: msg.attachedMedia[0]?.size,
        filename: msg.attachedMedia[0]?.filename,
      } : null,
    }));

    res.json({
      success: true,
      messages,
      total: messages.length,
      hasNextPage: messagePaginator.hasNextPage,
      hasPrevPage: messagePaginator.hasPrevPage,
    });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

/**
 * Send message to conversation
 * POST /api/conversations/:sid/messages
 * Body: { body: string, attributes?: object }
 */
app.post('/api/conversations/:sid/messages', async (req: TenantRequest, res) => {
  try {
    const { body, attributes } = req.body;

    if (!body) {
      res.status(400).json({ error: 'Message body is required' });
      return;
    }

    const client = await TenantClientManager.getClient(
      req.tenant!,
      req.userIdentity!
    );

    const conversation = await client.getConversationBySid(req.params.sid);

    const messageIndex = await conversation.sendMessage(body, attributes);

    res.json({
      success: true,
      messageIndex,
    });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

/**
 * Add participant to conversation
 * POST /api/conversations/:sid/participants
 * Body: { identity: string } for chat or { phoneNumber: string, proxyNumber: string } for SMS
 */
app.post('/api/conversations/:sid/participants', async (req: TenantRequest, res) => {
  try {
    const { identity, phoneNumber, proxyNumber } = req.body;

    const client = await TenantClientManager.getClient(
      req.tenant!,
      req.userIdentity!
    );

    const conversation = await client.getConversationBySid(req.params.sid);

    // Check participant limit
    const existingParticipants = await conversation.getParticipants();
    if (
      existingParticipants.length >=
      req.tenant!.features.maxParticipantsPerConversation
    ) {
      res.status(403).json({
        error: 'Participant limit reached',
        limit: req.tenant!.features.maxParticipantsPerConversation,
      });
      return;
    }

    let participant;

    if (identity) {
      // Add chat participant
      participant = await conversation.add(identity);
    } else if (phoneNumber && proxyNumber) {
      // Check SMS feature
      if (!req.tenant!.features.smsParticipants) {
        res.status(403).json({ error: 'SMS participants not enabled' });
        return;
      }

      // Add SMS participant
      participant = await conversation.addNonChatParticipant(
        proxyNumber,
        phoneNumber,
        { friendlyName: phoneNumber }
      );
    } else {
      res.status(400).json({
        error: 'Either identity or phoneNumber+proxyNumber required',
      });
      return;
    }

    res.json({
      success: true,
      participant: {
        sid: participant.sid,
        identity: participant.identity,
        type: participant.type,
      },
    });
  } catch (error) {
    console.error('Add participant error:', error);
    res.status(500).json({ error: 'Failed to add participant' });
  }
});

/**
 * Remove participant from conversation
 * DELETE /api/conversations/:sid/participants/:participantSid
 */
app.delete(
  '/api/conversations/:sid/participants/:participantSid',
  async (req: TenantRequest, res) => {
    try {
      const client = await TenantClientManager.getClient(
        req.tenant!,
        req.userIdentity!
      );

      const conversation = await client.getConversationBySid(req.params.sid);
      const participant = await conversation.getParticipantBySid(
        req.params.participantSid
      );

      await participant.remove();

      res.json({
        success: true,
        message: 'Participant removed',
      });
    } catch (error) {
      console.error('Remove participant error:', error);
      res.status(500).json({ error: 'Failed to remove participant' });
    }
  }
);

// ============================================================================
// FILEMAKER INTEGRATION ROUTES
// ============================================================================

/**
 * FileMaker webhook receiver
 * POST /api/filemaker/webhook
 */
app.post(
  '/api/filemaker/webhook',
  tenantResolutionMiddleware,
  async (req: TenantRequest, res) => {
    try {
      const { event, data } = req.body;

      console.log(`FileMaker webhook: ${event}`, data);

      // Process FileMaker events
      // Forward to appropriate handler

      res.json({ success: true, received: true });
    } catch (error) {
      console.error('FileMaker webhook error:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  }
);

/**
 * Sync data to FileMaker
 * POST /api/filemaker/sync
 */
app.post(
  '/api/filemaker/sync',
  tenantResolutionMiddleware,
  tenantAuthMiddleware,
  async (req: TenantRequest, res) => {
    try {
      if (!req.tenant!.filemaker?.syncEnabled) {
        res.status(403).json({ error: 'FileMaker sync not enabled' });
        return;
      }

      // Implement sync logic
      // This would push conversation data to FileMaker Data API

      res.json({
        success: true,
        message: 'Sync initiated',
      });
    } catch (error) {
      console.error('FileMaker sync error:', error);
      res.status(500).json({ error: 'Sync failed' });
    }
  }
);

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Validate user credentials against FileMaker or auth system
 */
async function validateUserCredentials(
  tenant: TenantConfig,
  identity: string,
  password: string
): Promise<boolean> {
  // In production, validate against FileMaker Data API
  // For demo, accept any non-empty credentials

  if (!tenant.filemaker) {
    return true; // No FileMaker integration, accept credentials
  }

  try {
    // Example: Call FileMaker Data API
    // const response = await axios.post(
    //   `${tenant.filemaker.serverUrl}/fmi/data/v1/databases/${tenant.filemaker.database}/sessions`,
    //   {},
    //   {
    //     auth: {
    //       username: identity,
    //       password: password,
    //     },
    //   }
    // );
    // return response.status === 200;

    // For demo purposes
    return identity.length > 0 && password.length > 0;
  } catch (error) {
    return false;
  }
}

// ============================================================================
// SERVER START
// ============================================================================

app.listen(PORT, () => {
  console.log(`Multi-Tenant API Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Active tenants: ${TenantRegistry.getActiveTenants().length}`);
});

export default app;
