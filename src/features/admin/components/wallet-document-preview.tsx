'use client';

import { Download, Eye } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { documentPreviewType, documentSource } from '@/lib/document-preview';
import type { UserDocument } from '@/services/client';

const DocumentPreview = dynamic(
  () =>
    import('@/components/content-preview/LessonContentPreview').then(
      module => module.LessonContentPreview
    ),
  { ssr: false, loading: () => <Skeleton className='h-96 w-full' /> }
);

export function WalletDocumentPreview({
  userUuid,
  document,
}: {
  userUuid: string;
  document: UserDocument;
}) {
  const [open, setOpen] = useState(false);
  const title = document.title || document.original_filename || 'Uploaded document';
  const source = documentSource({
    file_path:
      document.file_url ||
      document.file_path ||
      (userUuid && document.uuid
        ? `/api/v1/users/${encodeURIComponent(userUuid)}/profile/documents/${encodeURIComponent(document.uuid)}/file`
        : undefined),
  });
  const previewType = documentPreviewType(document);

  return (
    <>
      <Button type='button' variant='outline' size='sm' onClick={() => setOpen(true)}>
        <Eye className='size-4' />
        View document
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-4xl'>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {document.description || 'Review the uploaded evidence before saving a decision.'}
            </DialogDescription>
          </DialogHeader>
          {source && previewType ? (
            <DocumentPreview
              key={`${document.uuid}:${source}`}
              content={{
                file_url: source,
                title: document.original_filename || title,
                mime_type: document.mime_type,
              }}
              contentType={previewType}
            />
          ) : (
            <EmptyState
              variant='compact'
              title={
                source
                  ? 'Download this file to view it.'
                  : 'No accessible file URL was provided for this document.'
              }
            />
          )}
          {source ? (
            <Button variant='outline' asChild>
              <a href={source} download={document.original_filename || true}>
                <Download className='size-4' />
                Download document
              </a>
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
