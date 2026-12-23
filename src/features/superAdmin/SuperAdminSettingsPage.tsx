import React, { useEffect, useState } from 'react';
import {
  PageHeader,
  Card,
  Table,
  Badge,
  Button,
  Input,
  Modal,
  type Column,
} from '@/components';
import { Edit2 } from 'lucide-react';
import { fetchPlatformSettingsPreview } from '@/services/api/superAdminService';
import type { PreviewPlatformSetting } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

export const SuperAdminSettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<PreviewPlatformSetting[]>([]);
  const [editing, setEditing] = useState<PreviewPlatformSetting | null>(null);
  const [editValue, setEditValue] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void fetchPlatformSettingsPreview().then((res) => setSettings(res.data));
  }, []);

  const handleSaveSetting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSettings((prev) =>
      prev.map((item) =>
        item.key === editing.key
          ? {
              ...item,
              value: editValue,
              updatedAt: new Date().toISOString().slice(0, 10),
              updatedBy: 'Preview Super Admin',
            }
          : item
      )
    );
    setNotice(`Preview setting "${editing.key}" updated locally (Stage 5 endpoint pending).`);
    setEditing(null);
  };

  const columns: Column<PreviewPlatformSetting>[] = [
    {
      header: 'Setting Key',
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.key}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{row.description}</p>
        </div>
      ),
    },
    {
      header: 'Category',
      cell: (row) => (
        <Badge variant="indigo" className="capitalize">
          {row.category}
        </Badge>
      ),
    },
    {
      header: 'Value',
      cell: (row) => <span className="font-mono text-xs font-semibold text-slate-800">{row.value}</span>,
    },
    {
      header: 'Last Updated',
      cell: (row) => (
        <div className="text-[11px] text-slate-500">
          <p>{row.updatedAt}</p>
          <p>{row.updatedBy}</p>
        </div>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setEditing(row);
            setEditValue(row.value);
          }}
        >
          <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Platform Settings"
        description="Central configuration policies for Super Admin authentication, governance, and rollout state."
      />

      <PreviewModeBanner futureEndpoint="GET / PATCH /api/super-admin/settings" />

      {notice && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" className="underline ml-4 cursor-pointer" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <Card>
        <Table columns={columns} data={settings} keyExtractor={(row) => row.key} />
      </Card>

      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Update Platform Setting (Preview)"
        description={editing?.key}
      >
        <form onSubmit={handleSaveSetting} className="space-y-4">
          <Input
            label="Value"
            required
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            helperText={editing?.description}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save Preview
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
