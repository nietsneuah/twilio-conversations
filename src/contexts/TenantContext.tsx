/**
 * Tenant Context for React Application
 * Provides tenant configuration and utilities throughout the app
 */

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import axios from 'axios';

export interface TenantFeatures {
  maxConversations: number;
  maxParticipantsPerConversation: number;
  fileAttachments: boolean;
  smsParticipants: boolean;
  whatsappParticipants: boolean;
  pushNotifications: boolean;
  messageHistory: number;
  analytics: boolean;
}

export interface TenantBranding {
  primaryColor: string;
  secondaryColor: string;
  logoUrl: string;
  companyName: string;
  customCss?: string;
}

export interface TenantInfo {
  tenantId: string;
  tenantName: string;
  subdomain: string;
  branding: TenantBranding;
  features: TenantFeatures;
  maxUsers: number;
}

interface TenantContextType {
  tenant: TenantInfo | null;
  loading: boolean;
  error: string | null;
  hasFeature: (feature: keyof TenantFeatures) => boolean;
  refreshTenant: () => Promise<void>;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

interface TenantProviderProps {
  children: ReactNode;
  apiBaseUrl?: string;
}

/**
 * Tenant Provider Component
 * Fetches and manages tenant configuration
 */
export const TenantProvider: React.FC<TenantProviderProps> = ({
  children,
  apiBaseUrl = process.env.REACT_APP_API_BASE_URL || 'http://localhost:3001',
}) => {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  /**
   * Fetch tenant configuration from API
   */
  const fetchTenant = async (): Promise<void> => {
    try {
      setLoading(true);
      setError(null);

      const response = await axios.get(`${apiBaseUrl}/api/tenant/info`, {
        withCredentials: true,
      });

      setTenant(response.data);

      // Apply branding
      applyBranding(response.data.branding);
    } catch (err: any) {
      console.error('Failed to fetch tenant info:', err);
      setError(err.response?.data?.error || 'Failed to load tenant configuration');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Apply tenant branding to the application
   */
  const applyBranding = (branding: TenantBranding): void => {
    // Set CSS custom properties
    document.documentElement.style.setProperty('--tenant-primary-color', branding.primaryColor);
    document.documentElement.style.setProperty('--tenant-secondary-color', branding.secondaryColor);

    // Update page title
    document.title = `Conversations - ${branding.companyName}`;

    // Update favicon if available
    const favicon = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
    if (favicon && branding.logoUrl) {
      favicon.href = branding.logoUrl;
    }

    // Apply custom CSS if provided
    if (branding.customCss) {
      const styleElement = document.createElement('style');
      styleElement.innerHTML = branding.customCss;
      document.head.appendChild(styleElement);
    }
  };

  /**
   * Check if tenant has a specific feature enabled
   */
  const hasFeature = (feature: keyof TenantFeatures): boolean => {
    if (!tenant) return false;

    const featureValue = tenant.features[feature];

    if (typeof featureValue === 'boolean') {
      return featureValue;
    }

    if (typeof featureValue === 'number') {
      return featureValue > 0;
    }

    return false;
  };

  /**
   * Refresh tenant configuration
   */
  const refreshTenant = async (): Promise<void> => {
    await fetchTenant();
  };

  // Fetch tenant on mount
  useEffect(() => {
    fetchTenant();
  }, []);

  const value: TenantContextType = {
    tenant,
    loading,
    error,
    hasFeature,
    refreshTenant,
  };

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
};

/**
 * Hook to use tenant context
 */
export const useTenant = (): TenantContextType => {
  const context = useContext(TenantContext);

  if (context === undefined) {
    throw new Error('useTenant must be used within a TenantProvider');
  }

  return context;
};

/**
 * Higher-order component to require specific features
 */
export const withFeature = <P extends object>(
  Component: React.ComponentType<P>,
  requiredFeature: keyof TenantFeatures,
  fallback?: React.ReactNode
) => {
  return (props: P) => {
    const { hasFeature } = useTenant();

    if (!hasFeature(requiredFeature)) {
      if (fallback) {
        return <>{fallback}</>;
      }

      return (
        <div style={{ padding: '20px', textAlign: 'center' }}>
          <h3>Feature Not Available</h3>
          <p>This feature is not enabled for your organization.</p>
        </div>
      );
    }

    return <Component {...props} />;
  };
};

/**
 * Component to conditionally render based on feature availability
 */
export const FeatureGate: React.FC<{
  feature: keyof TenantFeatures;
  children: ReactNode;
  fallback?: ReactNode;
}> = ({ feature, children, fallback }) => {
  const { hasFeature } = useTenant();

  if (!hasFeature(feature)) {
    return <>{fallback || null}</>;
  }

  return <>{children}</>;
};
