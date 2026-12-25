import React from 'react';
import { Settings } from 'lucide-react';
import { Alert, Card, EmptyState, PageHeader } from '@/components';

export const SuperAdminSettingsPage: React.FC = () => {
  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-8">
      <PageHeader
        title="Platform Settings"
        description="Global platform configuration managed through the backend database."
      />

      <Alert type="info">
        Live Super Admin settings controls are not yet connected to a dedicated Super Admin API.
        Existing SystemSetting database records remain preserved and unmodified.
      </Alert>

      <Card className="p-6">
        <EmptyState
          icon={<Settings className="w-6 h-6" />}
          title="No Editable Platform Settings Available"
          description="Mock preview toggles have been removed so only real database-backed settings are shown."
        />
      </Card>
    </div>
  );
};
