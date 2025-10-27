/**
 * Multi-Tenant Configuration System
 * Supports multiple tenants with isolated Twilio accounts and configurations
 */

export interface TenantConfig {
  tenantId: string;
  tenantName: string;
  subdomain: string;
  twilioAccountSid: string;
  twilioApiKey: string;
  twilioApiSecret: string;
  twilioConversationsServiceSid: string;
  tokenServiceUrl: string;
  allowedDomains: string[];
  maxUsers: number;
  features: TenantFeatures;
  branding: TenantBranding;
  filemaker?: FileMakerConfig;
  createdAt: Date;
  status: 'active' | 'suspended' | 'trial';
}

export interface TenantFeatures {
  maxConversations: number;
  maxParticipantsPerConversation: number;
  fileAttachments: boolean;
  smsParticipants: boolean;
  whatsappParticipants: boolean;
  pushNotifications: boolean;
  messageHistory: number; // days to retain
  analytics: boolean;
}

export interface TenantBranding {
  primaryColor: string;
  secondaryColor: string;
  logoUrl: string;
  companyName: string;
  customCss?: string;
}

export interface FileMakerConfig {
  serverUrl: string;
  database: string;
  apiKey: string;
  webhookUrl: string;
  syncEnabled: boolean;
  syncInterval: number; // minutes
}

/**
 * Tenant Registry - In production, this would be stored in a database
 * For demo purposes, showing the structure
 */
export class TenantRegistry {
  private static tenants: Map<string, TenantConfig> = new Map();

  /**
   * Initialize tenant registry from database or configuration
   */
  static async initialize(): Promise<void> {
    // In production, load from database
    // For now, we'll support dynamic tenant loading
    console.log('Tenant registry initialized');
  }

  /**
   * Get tenant by subdomain
   */
  static getTenantBySubdomain(subdomain: string): TenantConfig | null {
    for (const [, tenant] of this.tenants) {
      if (tenant.subdomain === subdomain) {
        return tenant;
      }
    }
    return null;
  }

  /**
   * Get tenant by ID
   */
  static getTenantById(tenantId: string): TenantConfig | null {
    return this.tenants.get(tenantId) || null;
  }

  /**
   * Register a new tenant
   */
  static registerTenant(tenant: TenantConfig): void {
    this.tenants.set(tenant.tenantId, tenant);
  }

  /**
   * Update tenant configuration
   */
  static updateTenant(tenantId: string, updates: Partial<TenantConfig>): boolean {
    const tenant = this.tenants.get(tenantId);
    if (!tenant) return false;

    this.tenants.set(tenantId, { ...tenant, ...updates });
    return true;
  }

  /**
   * Remove tenant
   */
  static removeTenant(tenantId: string): boolean {
    return this.tenants.delete(tenantId);
  }

  /**
   * Get all active tenants
   */
  static getActiveTenants(): TenantConfig[] {
    return Array.from(this.tenants.values()).filter(
      (tenant) => tenant.status === 'active'
    );
  }

  /**
   * Validate tenant access
   */
  static validateTenantAccess(
    tenantId: string,
    userId: string
  ): Promise<boolean> {
    // Implement authorization logic
    // Check if user belongs to tenant
    return Promise.resolve(true);
  }
}

/**
 * Example tenant configurations
 */
export const EXAMPLE_TENANTS: TenantConfig[] = [
  {
    tenantId: 'tenant-healthcare-001',
    tenantName: 'Healthcare Solutions Inc',
    subdomain: 'healthcare',
    twilioAccountSid: 'AC_healthcare_account_sid',
    twilioApiKey: 'SK_healthcare_api_key',
    twilioApiSecret: 'healthcare_api_secret',
    twilioConversationsServiceSid: 'IS_healthcare_service',
    tokenServiceUrl: 'https://healthcare-token-service.example.com',
    allowedDomains: ['healthcare.example.com', '*.healthcare.example.com'],
    maxUsers: 500,
    features: {
      maxConversations: 100,
      maxParticipantsPerConversation: 50,
      fileAttachments: true,
      smsParticipants: true,
      whatsappParticipants: true,
      pushNotifications: true,
      messageHistory: 365,
      analytics: true,
    },
    branding: {
      primaryColor: '#0066CC',
      secondaryColor: '#00AA66',
      logoUrl: 'https://healthcare.example.com/logo.png',
      companyName: 'Healthcare Solutions Inc',
    },
    filemaker: {
      serverUrl: 'https://fms.healthcare.example.com',
      database: 'HealthcareConversations',
      apiKey: 'fm_api_key_healthcare',
      webhookUrl: 'https://fms.healthcare.example.com/webhooks/conversations',
      syncEnabled: true,
      syncInterval: 5,
    },
    createdAt: new Date('2024-01-01'),
    status: 'active',
  },
  {
    tenantId: 'tenant-realestate-002',
    tenantName: 'Premier Realty Group',
    subdomain: 'realty',
    twilioAccountSid: 'AC_realty_account_sid',
    twilioApiKey: 'SK_realty_api_key',
    twilioApiSecret: 'realty_api_secret',
    twilioConversationsServiceSid: 'IS_realty_service',
    tokenServiceUrl: 'https://realty-token-service.example.com',
    allowedDomains: ['realty.example.com'],
    maxUsers: 200,
    features: {
      maxConversations: 50,
      maxParticipantsPerConversation: 20,
      fileAttachments: true,
      smsParticipants: true,
      whatsappParticipants: false,
      pushNotifications: true,
      messageHistory: 90,
      analytics: true,
    },
    branding: {
      primaryColor: '#CC3333',
      secondaryColor: '#333333',
      logoUrl: 'https://realty.example.com/logo.png',
      companyName: 'Premier Realty Group',
    },
    filemaker: {
      serverUrl: 'https://fms.realty.example.com',
      database: 'RealtyConversations',
      apiKey: 'fm_api_key_realty',
      webhookUrl: 'https://fms.realty.example.com/webhooks/conversations',
      syncEnabled: true,
      syncInterval: 10,
    },
    createdAt: new Date('2024-02-15'),
    status: 'active',
  },
];

/**
 * Environment-based tenant resolution
 */
export class TenantResolver {
  /**
   * Extract tenant from hostname
   * Supports: tenant.conversations.example.com
   */
  static fromHostname(hostname: string): string | null {
    // Remove port if present
    const cleanHostname = hostname.split(':')[0];

    // Extract subdomain
    const parts = cleanHostname.split('.');

    if (parts.length >= 3) {
      // subdomain.domain.tld
      return parts[0];
    }

    return null;
  }

  /**
   * Extract tenant from URL path
   * Supports: /tenant/tenant-id/...
   */
  static fromPath(path: string): string | null {
    const match = path.match(/^\/tenant\/([a-zA-Z0-9-]+)/);
    return match ? match[1] : null;
  }

  /**
   * Extract tenant from query parameter
   * Supports: ?tenant=tenant-id
   */
  static fromQuery(search: string): string | null {
    const params = new URLSearchParams(search);
    return params.get('tenant');
  }

  /**
   * Resolve tenant configuration from request
   */
  static async resolve(
    hostname: string,
    path?: string,
    search?: string
  ): Promise<TenantConfig | null> {
    // Try subdomain first (most secure)
    let subdomain = this.fromHostname(hostname);

    if (subdomain) {
      const tenant = TenantRegistry.getTenantBySubdomain(subdomain);
      if (tenant) return tenant;
    }

    // Try path-based
    if (path) {
      const tenantId = this.fromPath(path);
      if (tenantId) {
        const tenant = TenantRegistry.getTenantById(tenantId);
        if (tenant) return tenant;
      }
    }

    // Try query parameter (least secure, use with caution)
    if (search) {
      const tenantId = this.fromQuery(search);
      if (tenantId) {
        const tenant = TenantRegistry.getTenantById(tenantId);
        if (tenant) return tenant;
      }
    }

    return null;
  }
}
