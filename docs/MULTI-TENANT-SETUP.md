# Multi-Tenant FileMaker Integration Setup Guide

This comprehensive guide walks you through setting up the multi-tenant Twilio Conversations solution with FileMaker integration.

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Prerequisites](#prerequisites)
3. [Deployment Options](#deployment-options)
4. [Setup Steps](#setup-steps)
5. [FileMaker Configuration](#filemaker-configuration)
6. [Testing](#testing)
7. [Production Deployment](#production-deployment)
8. [Monitoring and Maintenance](#monitoring-and-maintenance)

---

## Architecture Overview

### System Components

```
┌─────────────────────────────────────────────────────────────────┐
│                         Public Internet                         │
└────────────┬────────────────────────────────────────────┬───────┘
             │                                             │
             ▼                                             ▼
    ┌────────────────┐                            ┌───────────────┐
    │  Web Browsers  │                            │   FileMaker   │
    │   (Users)      │                            │    Clients    │
    └────────┬───────┘                            └───────┬───────┘
             │                                             │
             │ HTTPS                                  HTTPS│
             │                                             │
             ▼                                             ▼
    ┌────────────────────────────────────────────────────────────┐
    │         Load Balancer / Reverse Proxy (nginx)              │
    │         - SSL Termination                                  │
    │         - Subdomain Routing                                │
    └────────┬───────────────────────────────────────────────────┘
             │
             ├─────────────────┬─────────────────┐
             ▼                 ▼                 ▼
    ┌─────────────┐   ┌─────────────┐   ┌─────────────┐
    │React Web App│   │  API Server │   │  Static CDN │
    │   (Port     │   │  (Node.js)  │   │             │
    │    3000)    │   │  (Port 3001)│   │             │
    └─────────────┘   └──────┬──────┘   └─────────────┘
                             │
                             ├───────────────┬──────────────┐
                             ▼               ▼              ▼
                    ┌─────────────┐  ┌────────────┐  ┌──────────┐
                    │   Twilio    │  │ FileMaker  │  │ Database │
                    │Conversations│  │  Data API  │  │ (Tenant  │
                    │     API     │  │            │  │  Config) │
                    └─────────────┘  └────────────┘  └──────────┘
```

### Tenant Isolation Strategy

**Subdomain-Based (Recommended)**
- `healthcare.conversations.yourcompany.com` → Healthcare tenant
- `realty.conversations.yourcompany.com` → Realty tenant
- Each tenant uses separate Twilio accounts
- Complete data isolation
- Tenant-specific branding

---

## Prerequisites

### Required Accounts and Services

1. **Twilio Account**
   - One account per tenant (recommended for isolation)
   - Or one account with multiple Conversation Services
   - Account SID, API Key, API Secret
   - Conversations Service SID

2. **Domain and SSL**
   - Domain name (e.g., conversations.yourcompany.com)
   - Wildcard SSL certificate (*.conversations.yourcompany.com)
   - DNS access for subdomain configuration

3. **Hosting Infrastructure**
   - Node.js 18+ runtime
   - 2GB+ RAM recommended
   - Options: AWS, DigitalOcean, Heroku, Vercel

4. **FileMaker Environment**
   - FileMaker Server 19.6+ (for Data API)
   - FileMaker Pro 19+ (for development)
   - FileMaker database with schema (see FILEMAKER-SCHEMA.md)

5. **Development Tools**
   - Git
   - Node.js and npm/yarn
   - Code editor (VS Code recommended)

---

## Deployment Options

### Option 1: Single Server Deployment (Small Scale)

**Best for:** 1-5 tenants, <1000 users

```
Single Server (4GB RAM, 2 CPU)
├── nginx (reverse proxy)
├── React App (static files)
├── Node.js API Server
└── PostgreSQL (tenant config)
```

**Pros:**
- Simple setup
- Lower cost
- Easy maintenance

**Cons:**
- Single point of failure
- Limited scalability
- No geographic distribution

### Option 2: Microservices Deployment (Medium Scale)

**Best for:** 5-50 tenants, <10,000 users

```
Load Balancer
├── Web Server Cluster (2-3 nodes)
│   └── React App (CDN)
├── API Server Cluster (2-4 nodes)
│   └── Node.js with PM2
└── Database Cluster
    ├── Primary (read/write)
    └── Replica (read-only)
```

**Pros:**
- High availability
- Horizontal scaling
- Better performance

**Cons:**
- More complex
- Higher cost
- Requires DevOps expertise

### Option 3: Serverless Deployment (Large Scale)

**Best for:** 50+ tenants, 10,000+ users

```
AWS/Azure/GCP
├── CloudFront/CDN (React App)
├── API Gateway + Lambda (API Server)
├── RDS/Aurora (Database)
└── S3 (File Storage)
```

**Pros:**
- Auto-scaling
- Pay per use
- Global distribution
- Managed infrastructure

**Cons:**
- Vendor lock-in
- Cold start latency
- Complex debugging

---

## Setup Steps

### Step 1: Clone and Install

```bash
# Clone repository
git clone https://github.com/your-org/twilio-conversations.git
cd twilio-conversations

# Install dependencies
npm install

# Install API server dependencies
cd server
npm install
cd ..
```

### Step 2: Configure Environment Variables

Create `.env` file in the root:

```bash
# React App Configuration
REACT_APP_API_BASE_URL=https://api.conversations.yourcompany.com
REACT_APP_ENVIRONMENT=production

# API Server Configuration
NODE_ENV=production
PORT=3001
API_SECRET=your-secure-api-secret-here

# Database Configuration (for tenant config storage)
DATABASE_URL=postgresql://user:password@localhost:5432/tenants

# Logging
LOG_LEVEL=info
```

Create `server/.env` file:

```bash
# Twilio Configuration (defaults, can be overridden per tenant)
TWILIO_ACCOUNT_SID=your_default_account_sid
TWILIO_API_KEY=your_default_api_key
TWILIO_API_SECRET=your_default_api_secret

# JWT Configuration
JWT_SECRET=your-jwt-secret-min-32-chars
JWT_EXPIRES_IN=24h

# Rate Limiting
RATE_LIMIT_REQUESTS=100
RATE_LIMIT_WINDOW_MS=60000

# CORS
CORS_ORIGINS=https://*.conversations.yourcompany.com

# FileMaker Integration
FILEMAKER_WEBHOOK_SECRET=your-webhook-secret
```

### Step 3: Configure Tenants

Edit `multi-tenant-config.ts` or create database records:

```typescript
const tenant = {
  tenantId: 'tenant-yourcompany-001',
  tenantName: 'Your Company Inc',
  subdomain: 'yourcompany',
  twilioAccountSid: 'AC...',
  twilioApiKey: 'SK...',
  twilioApiSecret: '...',
  twilioConversationsServiceSid: 'IS...',
  // ... rest of configuration
};

TenantRegistry.registerTenant(tenant);
```

### Step 4: Build React Application

```bash
# Development build
npm run build

# The build folder will contain static files
# These can be served by nginx or a CDN
```

### Step 5: Configure Reverse Proxy (nginx)

Create `/etc/nginx/sites-available/conversations`:

```nginx
# Upstream servers
upstream api_backend {
    server localhost:3001;
    # Add more servers for load balancing
    # server localhost:3002;
}

upstream react_app {
    server localhost:3000;
}

# Redirect HTTP to HTTPS
server {
    listen 80;
    server_name *.conversations.yourcompany.com;
    return 301 https://$host$request_uri;
}

# Main HTTPS server
server {
    listen 443 ssl http2;
    server_name *.conversations.yourcompany.com;

    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/conversations.yourcompany.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/conversations.yourcompany.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;

    # Security Headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    # API Routes
    location /api/ {
        proxy_pass http://api_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;

        # Timeout settings
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }

    # React App
    location / {
        proxy_pass http://react_app;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    # Static files (if serving directly from nginx)
    # location / {
    #     root /var/www/conversations/build;
    #     try_files $uri $uri/ /index.html;
    #     expires 1y;
    #     add_header Cache-Control "public, immutable";
    # }

    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
}
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/conversations /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### Step 6: Configure DNS

Add wildcard DNS record:

```
Type: CNAME
Name: *.conversations
Value: conversations.yourcompany.com
TTL: 300
```

Or add specific subdomains:

```
healthcare.conversations.yourcompany.com → your-server-ip
realty.conversations.yourcompany.com → your-server-ip
```

### Step 7: Start Services

Using PM2 for process management:

```bash
# Install PM2 globally
npm install -g pm2

# Start API server
cd server
pm2 start api-server.ts --name conversations-api --interpreter ts-node

# Start React app (if not using nginx for static files)
cd ..
pm2 start npm --name conversations-web -- start

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
pm2 startup
```

### Step 8: Setup SSL with Let's Encrypt

```bash
# Install Certbot
sudo apt-get update
sudo apt-get install certbot python3-certbot-nginx

# Get wildcard certificate
sudo certbot certonly --manual --preferred-challenges=dns \
  -d conversations.yourcompany.com \
  -d *.conversations.yourcompany.com

# Follow instructions to add TXT record to DNS
# Certificate will be saved to /etc/letsencrypt/live/

# Setup auto-renewal
sudo certbot renew --dry-run
```

---

## FileMaker Configuration

### Step 1: Import Database Schema

1. Open FileMaker Pro
2. Create new database or use existing
3. Import schema from `FILEMAKER-SCHEMA.md`
4. Create all tables, fields, and relationships

### Step 2: Configure Data API

1. Open FileMaker Server Admin Console
2. Navigate to Database Server > FileMaker Data API
3. Enable Data API
4. Note the Data API URL: `https://your-fms.com/fmi/data/v1`

### Step 3: Create API User

1. In FileMaker Pro, open Manage Security
2. Create new account:
   - Account Name: `api_user`
   - Password: (strong password)
   - Privilege Set: Create new "API Access" with appropriate permissions
3. Enable this account for Data API access

### Step 4: Configure Webhooks (Optional)

For real-time sync from Twilio to FileMaker:

1. Create FileMaker script: `Process Twilio Webhook`
2. Expose via FileMaker WebDirect or custom web publishing
3. Add URL to Twilio Conversations webhook configuration

### Step 5: Create FileMaker Scripts

Import or create these essential scripts:

**Login Script:**
```filemaker
# Script: FM_Login_User
# Purpose: Authenticate user and get Twilio tokens

Set Variable [$url; Value: "https://api.conversations.yourcompany.com/api/auth/login"]
Set Variable [$identity; Value: USERS::user_identity]
Set Variable [$password; Value: Get(ScriptParameter)]

Set Variable [$json; Value: JSONSetElement("{}";
    ["identity"; $identity; JSONString];
    ["password"; $password; JSONString]
)]

Insert from URL [
    Select;
    Target: $$LOGIN_RESPONSE;
    $url;
    Verify SSL: On;
    cURL options:
        "-X POST" &
        "-H \"Content-Type: application/json\"" &
        "-d " & Quote($json)
]

If [Get(LastError) = 0]
    Set Variable [$$TWILIO_TOKEN; Value: JSONGetElement($$LOGIN_RESPONSE; "twilioToken")]
    Set Variable [$$API_TOKEN; Value: JSONGetElement($$LOGIN_RESPONSE; "apiToken")]
    Set Variable [$$USER_IDENTITY; Value: JSONGetElement($$LOGIN_RESPONSE; "identity")]

    Set Field [USERS::twilio_token; $$TWILIO_TOKEN]
    Set Field [USERS::api_token; $$API_TOKEN]
    Set Field [USERS::last_login; Get(CurrentTimestamp)]

    Show Custom Dialog ["Success"; "Logged in successfully"]
Else
    Show Custom Dialog ["Error"; "Login failed"]
End If
```

**Send Message Script:**
```filemaker
# Script: FM_Send_Message
# Purpose: Send message via API

Set Variable [$url; Value: "https://api.conversations.yourcompany.com/api/conversations/" & CONVERSATIONS::conversation_sid & "/messages"]
Set Variable [$body; Value: Get(ScriptParameter)] # Message text

Set Variable [$json; Value: JSONSetElement("{}";
    ["body"; $body; JSONString]
)]

Insert from URL [
    Select;
    Target: $$MESSAGE_RESPONSE;
    $url;
    Verify SSL: On;
    cURL options:
        "-X POST" &
        "-H \"Content-Type: application/json\"" &
        "-H \"Authorization: Bearer " & $$API_TOKEN & "\"" &
        "-d " & Quote($json)
]

If [Get(LastError) = 0]
    # Success - message sent
    Refresh Window
Else
    Show Custom Dialog ["Error"; "Failed to send message"]
End If
```

### Step 6: Configure Scheduled Sync

1. Open FileMaker Server Admin Console
2. Navigate to Admin API or Schedule Scripts
3. Create schedule:
   - Name: "Sync Conversations"
   - Script: "FM_Sync_All_Conversations"
   - Frequency: Every 5 minutes
   - Enabled: Yes

---

## Testing

### Test Subdomain Resolution

```bash
# Test DNS
nslookup healthcare.conversations.yourcompany.com

# Test HTTPS
curl -I https://healthcare.conversations.yourcompany.com
```

### Test API Endpoints

```bash
# Test health check
curl https://api.conversations.yourcompany.com/health

# Test tenant info
curl https://healthcare.conversations.yourcompany.com/api/tenant/info

# Test login
curl -X POST https://healthcare.conversations.yourcompany.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identity":"testuser","password":"testpass"}'
```

### Test FileMaker Integration

1. Open FileMaker database
2. Go to Users layout
3. Create test user
4. Run `FM_Login_User` script
5. Verify tokens are retrieved
6. Test sending message

---

## Production Deployment Checklist

- [ ] Environment variables configured
- [ ] SSL certificates installed
- [ ] DNS configured correctly
- [ ] Firewall rules configured
- [ ] Database backups automated
- [ ] Monitoring setup (see below)
- [ ] Error tracking configured
- [ ] Rate limiting tested
- [ ] Security headers verified
- [ ] Load testing completed
- [ ] Documentation updated
- [ ] Team trained
- [ ] Rollback plan documented

---

## Monitoring and Maintenance

### Application Monitoring

**Uptime Monitoring:**
- Use services like Pingdom, UptimeRobot, or StatusCake
- Monitor all subdomains
- Alert on downtime

**Performance Monitoring:**
- New Relic, Datadog, or AppDynamics
- Track API response times
- Monitor database queries
- Alert on slow responses

**Error Tracking:**
- Sentry, Rollbar, or Bugsnag
- Track JavaScript errors (React app)
- Track Node.js errors (API server)
- Alert on error spikes

### Log Management

```bash
# API Server Logs
pm2 logs conversations-api

# nginx Logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# FileMaker Logs
# Check FileMaker Server Admin Console
```

Centralized logging with ELK stack or similar:
- Elasticsearch for storage
- Logstash for processing
- Kibana for visualization

### Backup Strategy

**Database Backups:**
- Daily automated backups
- Weekly full backups
- Monthly archives
- Test restoration regularly

**FileMaker Backups:**
- FileMaker Server automated backups
- Daily schedule
- Store off-server
- 30-day retention

**Code Backups:**
- Git repository (primary)
- Server file system snapshots (weekly)

### Security Maintenance

- [ ] Monthly security updates
- [ ] SSL certificate renewal (3 months before expiration)
- [ ] Review access logs for suspicious activity
- [ ] Update dependencies regularly
- [ ] Security audit quarterly
- [ ] Penetration testing annually

### Scaling Considerations

**When to scale:**
- API response time > 500ms consistently
- CPU usage > 80% for extended periods
- Memory usage > 90%
- Growing number of tenants
- Increased user base

**Scaling options:**
1. Vertical scaling (larger server)
2. Horizontal scaling (more servers + load balancer)
3. Database optimization (indexes, caching)
4. CDN for static assets
5. Redis for session storage

---

## Troubleshooting

### Common Issues

**Issue:** Tenant not found
**Solution:** Check subdomain DNS, verify tenant registered in system

**Issue:** Authentication fails
**Solution:** Verify JWT secret matches, check token expiration, validate Twilio credentials

**Issue:** Messages not sending
**Solution:** Check Twilio account status, verify conversation SID, check API rate limits

**Issue:** FileMaker sync not working
**Solution:** Verify Data API enabled, check credentials, review script logs

---

## Support and Resources

- [Twilio Conversations Documentation](https://www.twilio.com/docs/conversations)
- [FileMaker Data API Guide](https://help.claris.com/en/data-api-guide/)
- [GitHub Repository Issues](https://github.com/your-org/twilio-conversations/issues)

---

**Last Updated:** 2025-10-27
**Version:** 2.0.0
