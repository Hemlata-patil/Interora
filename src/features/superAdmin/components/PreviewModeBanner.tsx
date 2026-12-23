import React from 'react';
import { Alert, Badge } from '@/components';

export interface PreviewModeBannerProps {
  futureEndpoint: string;
  note?: string;
}

export const PreviewModeBanner: React.FC<PreviewModeBannerProps> = ({
  futureEndpoint,
  note,
}) => {
  return (
    <Alert type="info" title="Preview Data Mode (Stage 2A Frontend)">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <span>
          This module displays clearly labeled preview data (<code className="font-mono">previewData.ts</code>).
          All create, edit, and status actions are local previews only and do not persist to any
          database. {note ? note : null}
        </span>
        <Badge variant="indigo" className="shrink-0 font-mono text-[11px]">
          Target: {futureEndpoint}
        </Badge>
      </div>
    </Alert>
  );
};
