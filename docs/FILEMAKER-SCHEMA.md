# FileMaker Database Schema for Multi-Tenant Conversations

This document describes the recommended FileMaker database schema for integrating with the Twilio Conversations multi-tenant solution.

## Overview

The schema supports:
- Multiple tenants with isolated data
- Conversation management
- Message tracking with delivery status
- Participant management
- User authentication
- Audit logging

## Database Structure

### Table: TENANTS

Stores tenant configuration and metadata.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_tenant` | Serial Number | Primary key | Yes (Primary) |
| `tenant_id` | Text (50) | Unique tenant identifier (e.g., "tenant-healthcare-001") | Yes (Unique) |
| `tenant_name` | Text (255) | Display name | No |
| `subdomain` | Text (50) | Subdomain for URL (e.g., "healthcare") | Yes (Unique) |
| `twilio_account_sid` | Text (100) | Twilio Account SID | No |
| `twilio_api_key` | Text (100) | Twilio API Key | No |
| `twilio_api_secret` | Text (100) | Twilio API Secret (encrypted) | No |
| `twilio_service_sid` | Text (100) | Twilio Conversations Service SID | No |
| `token_service_url` | Text (255) | Token generation endpoint | No |
| `status` | Text (20) | active, suspended, trial | Yes |
| `max_users` | Number | Maximum users allowed | No |
| `max_conversations` | Number | Maximum conversations allowed | No |
| `feature_file_attachments` | Number (Boolean) | File attachments enabled (0/1) | No |
| `feature_sms_participants` | Number (Boolean) | SMS participants enabled (0/1) | No |
| `feature_whatsapp` | Number (Boolean) | WhatsApp participants enabled (0/1) | No |
| `branding_primary_color` | Text (20) | Primary brand color (hex) | No |
| `branding_secondary_color` | Text (20) | Secondary brand color (hex) | No |
| `branding_logo_url` | Text (255) | Logo URL | No |
| `branding_company_name` | Text (255) | Company name | No |
| `created_date` | Timestamp | Record creation date | Yes |
| `modified_date` | Timestamp | Last modification date | No |

**Relationships:**
- One-to-Many with USERS
- One-to-Many with CONVERSATIONS
- One-to-Many with AUDIT_LOG

---

### Table: USERS

Stores user accounts with tenant association.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_user` | Serial Number | Primary key | Yes (Primary) |
| `id_tenant_fk` | Number | Foreign key to TENANTS | Yes |
| `user_identity` | Text (100) | Twilio identity (username) | Yes (Unique with tenant) |
| `email` | Text (255) | Email address | Yes |
| `password_hash` | Text (255) | Bcrypt password hash | No |
| `full_name` | Text (255) | User's full name | No |
| `phone_number` | Text (50) | Phone number | No |
| `twilio_token` | Text (500) | Current Twilio access token | No |
| `api_token` | Text (500) | Current API JWT token | No |
| `token_expires` | Timestamp | Token expiration time | Yes |
| `last_login` | Timestamp | Last login timestamp | Yes |
| `status` | Text (20) | active, inactive, suspended | Yes |
| `created_date` | Timestamp | Account creation date | Yes |
| `modified_date` | Timestamp | Last modification date | No |

**Relationships:**
- Many-to-One with TENANTS
- One-to-Many with CONVERSATION_PARTICIPANTS
- One-to-Many with MESSAGES

**Compound Index:** `(id_tenant_fk, user_identity)` for tenant-scoped lookups

---

### Table: CONVERSATIONS

Stores conversation metadata with tenant isolation.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_conversation` | Serial Number | Primary key | Yes (Primary) |
| `id_tenant_fk` | Number | Foreign key to TENANTS | Yes |
| `conversation_sid` | Text (100) | Twilio Conversation SID | Yes (Unique) |
| `friendly_name` | Text (255) | Display name | No |
| `unique_name` | Text (255) | Optional unique identifier | Yes |
| `state` | Text (20) | active, inactive, closed | Yes |
| `created_by` | Text (100) | Creator identity | No |
| `date_created` | Timestamp | Twilio creation date | Yes |
| `date_updated` | Timestamp | Twilio last update date | Yes |
| `last_message_date` | Timestamp | Date of last message | Yes |
| `last_message_text` | Text | Preview of last message | No |
| `attributes` | Text | JSON attributes | No |
| `participant_count` | Number | Number of participants | No |
| `unread_messages_count` | Number | Unread message count | No |
| `status_filemaker` | Text (20) | FileMaker-specific status | Yes |
| `synced_date` | Timestamp | Last sync with Twilio | No |
| `created_date` | Timestamp | FileMaker record creation | Yes |
| `modified_date` | Timestamp | Last modification date | No |

**Relationships:**
- Many-to-One with TENANTS
- One-to-Many with MESSAGES
- One-to-Many with CONVERSATION_PARTICIPANTS

**Compound Index:** `(id_tenant_fk, conversation_sid)` for tenant-scoped lookups

---

### Table: CONVERSATION_PARTICIPANTS

Join table linking users to conversations.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_participant` | Serial Number | Primary key | Yes (Primary) |
| `id_conversation_fk` | Number | Foreign key to CONVERSATIONS | Yes |
| `id_user_fk` | Number | Foreign key to USERS (nullable for SMS) | Yes |
| `id_tenant_fk` | Number | Foreign key to TENANTS | Yes |
| `participant_sid` | Text (100) | Twilio Participant SID | Yes (Unique) |
| `identity` | Text (100) | Participant identity or phone | No |
| `type` | Text (20) | chat, sms, whatsapp | Yes |
| `role` | Text (20) | admin, member | No |
| `last_read_message_index` | Number | Index of last read message | No |
| `last_read_timestamp` | Timestamp | Time of last read | No |
| `date_joined` | Timestamp | When participant joined | Yes |
| `date_left` | Timestamp | When participant left (nullable) | No |
| `status` | Text (20) | active, left, removed | Yes |
| `created_date` | Timestamp | Record creation date | Yes |
| `modified_date` | Timestamp | Last modification date | No |

**Relationships:**
- Many-to-One with CONVERSATIONS
- Many-to-One with USERS
- Many-to-One with TENANTS

**Compound Index:** `(id_conversation_fk, id_user_fk)` for participant lookups

---

### Table: MESSAGES

Stores all conversation messages with delivery tracking.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_message` | Serial Number | Primary key | Yes (Primary) |
| `id_conversation_fk` | Number | Foreign key to CONVERSATIONS | Yes |
| `id_tenant_fk` | Number | Foreign key to TENANTS | Yes |
| `message_sid` | Text (100) | Twilio Message SID | Yes (Unique) |
| `message_index` | Number | Sequential message index | Yes |
| `author` | Text (100) | Message author identity | Yes |
| `body` | Text | Message text content | No |
| `message_type` | Text (20) | text, media, system | Yes |
| `date_created` | Timestamp | Twilio creation timestamp | Yes |
| `date_updated` | Timestamp | Twilio update timestamp | No |
| `aggregated_delivery_receipt` | Text (20) | sent, delivered, read, failed | Yes |
| `attributes` | Text | JSON attributes | No |
| `media_sid` | Text (100) | Attached media SID | No |
| `media_filename` | Text (255) | Original filename | No |
| `media_content_type` | Text (100) | MIME type | No |
| `media_size` | Number | File size in bytes | No |
| `direction` | Text (20) | inbound, outbound | Yes |
| `filemaker_record_id` | Number | Associated FileMaker record | Yes |
| `synced_date` | Timestamp | Last sync timestamp | No |
| `created_date` | Timestamp | Record creation date | Yes |
| `modified_date` | Timestamp | Last modification date | No |

**Relationships:**
- Many-to-One with CONVERSATIONS
- Many-to-One with TENANTS
- One-to-Many with MESSAGE_DELIVERY_RECEIPTS

**Compound Indexes:**
- `(id_conversation_fk, message_index)` for ordered message retrieval
- `(id_tenant_fk, date_created)` for tenant message history
- `(author, date_created)` for user message history

---

### Table: MESSAGE_DELIVERY_RECEIPTS

Tracks message delivery status per participant.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_receipt` | Serial Number | Primary key | Yes (Primary) |
| `id_message_fk` | Number | Foreign key to MESSAGES | Yes |
| `id_participant_fk` | Number | Foreign key to CONVERSATION_PARTICIPANTS | Yes |
| `status` | Text (20) | none, sent, delivered, read, failed | Yes |
| `error_code` | Number | Error code if failed | No |
| `timestamp` | Timestamp | Status update time | Yes |
| `created_date` | Timestamp | Record creation date | Yes |

**Relationships:**
- Many-to-One with MESSAGES
- Many-to-One with CONVERSATION_PARTICIPANTS

**Compound Index:** `(id_message_fk, id_participant_fk)` for receipt lookups

---

### Table: AUDIT_LOG

Comprehensive audit trail for compliance.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_audit` | Serial Number | Primary key | Yes (Primary) |
| `id_tenant_fk` | Number | Foreign key to TENANTS | Yes |
| `id_user_fk` | Number | Foreign key to USERS (nullable) | Yes |
| `event_type` | Text (50) | login, logout, message_sent, etc. | Yes |
| `event_timestamp` | Timestamp | When event occurred | Yes |
| `resource_type` | Text (50) | conversation, message, participant | Yes |
| `resource_id` | Text (100) | SID or ID of resource | Yes |
| `action` | Text (50) | create, read, update, delete | Yes |
| `ip_address` | Text (50) | Client IP address | No |
| `user_agent` | Text (255) | Browser/client info | No |
| `status` | Text (20) | success, failure | Yes |
| `error_message` | Text | Error details if failed | No |
| `request_data` | Text | JSON request payload | No |
| `response_data` | Text | JSON response payload | No |
| `created_date` | Timestamp | Record creation date | Yes |

**Relationships:**
- Many-to-One with TENANTS
- Many-to-One with USERS

**Compound Indexes:**
- `(id_tenant_fk, event_timestamp)` for tenant audit queries
- `(id_user_fk, event_timestamp)` for user activity
- `(event_type, event_timestamp)` for event-specific queries

---

### Table: SYNC_STATUS

Tracks synchronization status between Twilio and FileMaker.

| Field Name | Type | Description | Indexed |
|------------|------|-------------|---------|
| `id_sync` | Serial Number | Primary key | Yes (Primary) |
| `id_tenant_fk` | Number | Foreign key to TENANTS | Yes |
| `sync_type` | Text (50) | conversations, messages, participants | Yes |
| `resource_sid` | Text (100) | Twilio resource SID | Yes |
| `sync_direction` | Text (20) | twilio_to_fm, fm_to_twilio | Yes |
| `sync_status` | Text (20) | pending, in_progress, completed, failed | Yes |
| `last_sync_date` | Timestamp | Last successful sync | Yes |
| `next_sync_date` | Timestamp | Scheduled next sync | Yes |
| `error_count` | Number | Number of consecutive errors | No |
| `last_error` | Text | Last error message | No |
| `created_date` | Timestamp | Record creation date | Yes |
| `modified_date` | Timestamp | Last modification date | No |

**Relationships:**
- Many-to-One with TENANTS

**Compound Index:** `(sync_status, next_sync_date)` for sync scheduler

---

## Value Lists

### vl_tenant_status
- active
- suspended
- trial
- cancelled

### vl_user_status
- active
- inactive
- suspended
- pending

### vl_conversation_state
- active
- inactive
- closed

### vl_participant_type
- chat
- sms
- whatsapp

### vl_message_type
- text
- media
- system

### vl_delivery_status
- none
- sent
- delivered
- read
- failed

### vl_event_type
- login
- logout
- token_refresh
- conversation_created
- conversation_joined
- conversation_left
- message_sent
- message_received
- participant_added
- participant_removed
- file_uploaded

---

## Security and Access

### Privilege Sets

**Admin**
- Full access to all tables
- Can manage tenants and users
- Access to audit logs

**Tenant Admin**
- Full access within their tenant only
- Can manage users in their tenant
- Can view their tenant's audit log
- Record-level security: `id_tenant_fk = $USER_TENANT_ID`

**Standard User**
- Read/write conversations they participate in
- Read/write messages in their conversations
- Read participants in their conversations
- No access to admin tables
- Record-level security: `Participant in conversation`

### Record-Level Security Example

For CONVERSATIONS table:
```
[Full Access] privilege set calculation:
GetField("TENANTS::id_tenant") = $$USER_TENANT_ID
```

For MESSAGES table:
```
[View] privilege set calculation:
Let([
  conversationSid = MESSAGES::id_conversation_fk;
  userParticipates = Count(
    CONVERSATION_PARTICIPANTS::id_participant
    WHERE id_conversation_fk = conversationSid
    AND id_user_fk = $$USER_ID
  )
];
  userParticipates > 0
)
```

---

## Recommended Layouts

### Tenant Management
- List view of all tenants
- Detail view with configuration
- Feature toggles
- Branding settings

### User Management
- Tenant-filtered user list
- User detail with login history
- Password reset functionality

### Conversations
- List view with search and filter
- Detail view with message history
- Participant management portal
- Message composer

### Messages
- Threaded conversation view
- Message search
- Delivery receipt indicators
- File attachment handling

### Audit Log
- Filterable log viewer
- Export to CSV
- Date range selector

---

## Scripts

### Authentication Scripts
- `Login User` - Authenticate and get tokens
- `Refresh Token` - Refresh expired tokens
- `Logout User` - Clear session

### Conversation Scripts
- `Create Conversation` - Create new conversation
- `Join Conversation` - Add user to conversation
- `Leave Conversation` - Remove user from conversation
- `Sync Conversations` - Fetch from Twilio
- `Archive Conversation` - Close and archive

### Message Scripts
- `Send Message` - Send message via API
- `Fetch New Messages` - Poll for new messages
- `Sync Messages` - Full message sync
- `Mark Messages Read` - Update read receipts
- `Upload File` - Handle file attachments

### Participant Scripts
- `Add Participant` - Add user/phone to conversation
- `Remove Participant` - Remove from conversation
- `Update Read Index` - Update last read position

### Sync Scripts
- `Full Sync` - Comprehensive data sync
- `Incremental Sync` - Sync changes only
- `Webhook Handler` - Process Twilio webhooks

---

## Custom Functions

### CF_GetTenantConfig (tenantId)
Returns tenant configuration as JSON

### CF_ValidateToken (token)
Validates JWT token expiration

### CF_FormatPhoneNumber (phone)
Formats phone number for Twilio

### CF_GenerateWebhookSignature (payload; secret)
Validates Twilio webhook signatures

### CF_IsUserInConversation (userId; conversationId)
Checks if user has access to conversation

---

## Integration Notes

1. **Token Management**: Tokens expire after 24 hours. Implement automatic refresh.

2. **Webhook Processing**: Use FileMaker's Data API or custom web publishing to receive webhooks.

3. **Background Sync**: Use FileMaker Server's scheduled scripts for periodic sync (every 5-15 minutes).

4. **Real-time Updates**: Consider using FileMaker's Progressive Web App features with WebSocket connections.

5. **File Storage**: Store file attachments in FileMaker containers or external storage (S3).

6. **Multi-Tenant Isolation**: Always include tenant filter in all queries and scripts.

---

## Performance Optimization

1. **Indexing**: All foreign keys and frequently queried fields should be indexed.

2. **Caching**: Cache tenant configurations and user tokens in global variables.

3. **Pagination**: Implement cursor-based pagination for large message lists.

4. **Lazy Loading**: Load messages on-demand rather than all at once.

5. **Archive Strategy**: Move closed conversations to archive tables after 90 days.

---

## Backup and Disaster Recovery

1. **Daily Backups**: Schedule daily FileMaker Server backups.

2. **Twilio as Source of Truth**: Twilio retains data, FileMaker is cache.

3. **Re-sync Capability**: Ability to rebuild FileMaker database from Twilio data.

4. **Export Functionality**: Allow tenants to export their conversation history.

---

This schema provides a robust foundation for multi-tenant Twilio Conversations integration with FileMaker, with proper data isolation, security, and scalability.
