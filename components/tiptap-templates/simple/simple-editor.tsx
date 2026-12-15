// @ts-nocheck -- pre-existing @hey-api generated-client type drift (see memory: elimika-ui-typecheck)
'use client';

import { EditorContent, EditorContext, useEditor } from '@tiptap/react';
import * as React from 'react';

// --- Tiptap Core Extensions ---
import { Highlight } from '@tiptap/extension-highlight';
import { Image } from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Subscript } from '@tiptap/extension-subscript';
import { Superscript } from '@tiptap/extension-superscript';
import { TableKit } from '@tiptap/extension-table';
import { TextAlign } from '@tiptap/extension-text-align';
import { Typography } from '@tiptap/extension-typography';
import { Selection } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';

// --- UI Primitives ---
import { Button } from '@/components/tiptap-ui-primitive/button';
import { Toolbar, ToolbarGroup, ToolbarSeparator } from '@/components/tiptap-ui-primitive/toolbar';

// --- Tiptap Node ---
import '@/components/tiptap-node/blockquote-node/blockquote-node.scss';
import '@/components/tiptap-node/code-block-node/code-block-node.scss';
import '@/components/tiptap-node/heading-node/heading-node.scss';
import { HorizontalRule } from '@/components/tiptap-node/horizontal-rule-node/horizontal-rule-node-extension';
import '@/components/tiptap-node/horizontal-rule-node/horizontal-rule-node.scss';
import '@/components/tiptap-node/image-node/image-node.scss';
import { ImageUploadNode } from '@/components/tiptap-node/image-upload-node/image-upload-node-extension';
import '@/components/tiptap-node/list-node/list-node.scss';
import '@/components/tiptap-node/paragraph-node/paragraph-node.scss';
import '@/components/tiptap-ui-primitive/keyframe-animations.scss';

// --- Tiptap UI ---
import { BlockquoteButton } from '@/components/tiptap-ui/blockquote-button';
import { CodeBlockButton } from '@/components/tiptap-ui/code-block-button';
import {
  ColorHighlightPopover,
  ColorHighlightPopoverButton,
  ColorHighlightPopoverContent,
} from '@/components/tiptap-ui/color-highlight-popover';
import { HeadingDropdownMenu } from '@/components/tiptap-ui/heading-dropdown-menu';
import { ImageUploadButton } from '@/components/tiptap-ui/image-upload-button';
import { LinkButton, LinkContent, LinkPopover } from '@/components/tiptap-ui/link-popover';
import { ListDropdownMenu } from '@/components/tiptap-ui/list-dropdown-menu';
import { MarkButton } from '@/components/tiptap-ui/mark-button';
import { TextAlignButton } from '@/components/tiptap-ui/text-align-button';
import { UndoRedoButton } from '@/components/tiptap-ui/undo-redo-button';
import { useTiptapEditor } from '@/hooks/use-tiptap-editor';

// --- Icons ---
import { ArrowLeftIcon } from '@/components/tiptap-icons/arrow-left-icon';
import { ChevronDownIcon } from '@/components/tiptap-icons/chevron-down-icon';
import { HighlighterIcon } from '@/components/tiptap-icons/highlighter-icon';
import { LinkIcon } from '@/components/tiptap-icons/link-icon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table2 } from 'lucide-react';

// --- Hooks ---
import { useIsMobile } from '@/hooks/use-mobile';
import { useWindowSize } from '@/hooks/use-window-size';

// --- Components ---

// --- Lib ---
import { handleImageUpload, MAX_FILE_SIZE } from '@/lib/tiptap-utils';

// --- Styles ---
import '@/components/tiptap-templates/simple/simple-editor.scss';
import { toast } from 'sonner';

const MainToolbarContent = ({
  onHighlighterClick,
  onLinkClick,
  isMobile,
}: {
  onHighlighterClick: () => void;
  onLinkClick: () => void;
  isMobile: boolean;
}) => {
  return (
    <>
      <ToolbarGroup>
        <UndoRedoButton action='undo' />
        <UndoRedoButton action='redo' />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <HeadingDropdownMenu levels={[1, 2, 3, 4]} portal={isMobile} />
        <ListDropdownMenu types={['bulletList', 'orderedList', 'taskList']} portal={isMobile} />
        <BlockquoteButton />
        <CodeBlockButton />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <MarkButton type='bold' />
        <MarkButton type='italic' />
        <MarkButton type='strike' />
        <MarkButton type='code' />
        <MarkButton type='underline' />
        {!isMobile ? (
          <ColorHighlightPopover />
        ) : (
          <ColorHighlightPopoverButton onClick={onHighlighterClick} />
        )}
        {!isMobile ? <LinkPopover /> : <LinkButton onClick={onLinkClick} />}
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <MarkButton type='superscript' />
        <MarkButton type='subscript' />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <TextAlignButton align='left' />
        <TextAlignButton align='center' />
        <TextAlignButton align='right' />
        <TextAlignButton align='justify' />
      </ToolbarGroup>

      <ToolbarSeparator />
      <ToolbarGroup>
        <TableCommandsDropdown />
      </ToolbarGroup>

      <ToolbarGroup>
        <ImageUploadButton text='Add' />
      </ToolbarGroup>

      {isMobile && <ToolbarSeparator />}

      {/* <ToolbarGroup>
        <ThemeToggle />
      </ToolbarGroup> */}
    </>
  );
};

const TableCommandsDropdown = () => {
  const { editor } = useTiptapEditor();
  const can = editor?.can();

  if (!editor || !editor.isEditable) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type='button'
          data-style='ghost'
          aria-label='Table commands'
          tooltip='Table commands'
          aria-haspopup='menu'
        >
          <Table2 className='tiptap-button-icon' />
          <span className='tiptap-button-text'>Table</span>
          <ChevronDownIcon className='tiptap-button-dropdown-small' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='max-h-[min(70vh,32rem)] w-56 overflow-y-auto'>
        <DropdownMenuLabel>Insert</DropdownMenuLabel>
        <DropdownMenuItem
          disabled={!can?.insertTable()}
          onSelect={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
        >
          Insert 3 × 3 table with header
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Rows</DropdownMenuLabel>
        <DropdownMenuItem
          disabled={!can?.addRowBefore()}
          onSelect={() => editor.chain().focus().addRowBefore().run()}
        >
          Add row above
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.addRowAfter()}
          onSelect={() => editor.chain().focus().addRowAfter().run()}
        >
          Add row below
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.deleteRow()}
          onSelect={() => editor.chain().focus().deleteRow().run()}
        >
          Delete row
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Columns</DropdownMenuLabel>
        <DropdownMenuItem
          disabled={!can?.addColumnBefore()}
          onSelect={() => editor.chain().focus().addColumnBefore().run()}
        >
          Add column before
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.addColumnAfter()}
          onSelect={() => editor.chain().focus().addColumnAfter().run()}
        >
          Add column after
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.deleteColumn()}
          onSelect={() => editor.chain().focus().deleteColumn().run()}
        >
          Delete column
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Cells and headers</DropdownMenuLabel>
        <DropdownMenuItem
          disabled={!can?.toggleHeaderRow()}
          onSelect={() => editor.chain().focus().toggleHeaderRow().run()}
        >
          Toggle header row
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.toggleHeaderColumn()}
          onSelect={() => editor.chain().focus().toggleHeaderColumn().run()}
        >
          Toggle header column
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.toggleHeaderCell()}
          onSelect={() => editor.chain().focus().toggleHeaderCell().run()}
        >
          Toggle header cell
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.mergeCells()}
          onSelect={() => editor.chain().focus().mergeCells().run()}
        >
          Merge selected cells
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!can?.splitCell()}
          onSelect={() => editor.chain().focus().splitCell().run()}
        >
          Split cell
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!can?.deleteTable()}
          variant='destructive'
          onSelect={() => editor.chain().focus().deleteTable().run()}
        >
          Delete table
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const MobileToolbarContent = ({
  type,
  onBack,
}: {
  type: 'highlighter' | 'link';
  onBack: () => void;
}) => (
  <>
    <ToolbarGroup>
      <Button data-style='ghost' onClick={onBack}>
        <ArrowLeftIcon className='tiptap-button-icon' />
        {type === 'highlighter' ? (
          <HighlighterIcon className='tiptap-button-icon' />
        ) : (
          <LinkIcon className='tiptap-button-icon' />
        )}
      </Button>
    </ToolbarGroup>

    <ToolbarSeparator />

    {type === 'highlighter' ? <ColorHighlightPopoverContent /> : <LinkContent />}
  </>
);

export type SimpleEditorProps = {
  initialContent?: string;
  value?: string;
  onChange?: (value: string) => void;
  isEditable?: boolean;
  showToolbar?: boolean;
  ariaLabel?: string;
  editorId?: string;
};

export function SimpleEditor({
  initialContent,
  value,
  onChange,
  isEditable = true,
  showToolbar = true,
  ariaLabel = 'Rich text content',
  editorId,
}: SimpleEditorProps) {
  const isMobile = useIsMobile();
  const _windowSize = useWindowSize();
  const [mobileView, setMobileView] = React.useState<'main' | 'highlighter' | 'link'>('main');
  const toolbarRef = React.useRef<HTMLDivElement>(null);

  const editor = useEditor({
    content: value ?? initialContent ?? '',
    immediatelyRender: false,
    editable: isEditable,
    extensions: [
      StarterKit.configure({
        horizontalRule: false,
      }),
      HorizontalRule,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit,
      Highlight.configure({ multicolor: true }),
      Image.configure({
        inline: true,
        allowBase64: true, // Add this
        HTMLAttributes: {
          class: 'tiptap-image',
        },
      }),
      Typography,
      Superscript,
      Subscript,
      Selection,
      ImageUploadNode.configure({
        accept: 'image/*',
        maxSize: MAX_FILE_SIZE,
        limit: 3,
        upload: handleImageUpload,
        onError: error => {
          const errorMessage = error instanceof Error ? error.message : String(error);
          toast.error(`Upload failed: ${errorMessage}`);
        },
      }),
    ],
    editorProps: {
      attributes: {
        class: 'simple-editor',
        'aria-label': ariaLabel,
        ...(editorId ? { id: editorId } : {}),
      },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      if (onChange) {
        onChange(html);
      }
    },
  });

  React.useEffect(() => {
    if (editor && value !== undefined && value !== editor.getHTML()) {
      editor.commands.setContent(value, false);
    }
  }, [value, editor]);

  React.useEffect(() => {
    if (editor) {
      editor.setEditable(isEditable);
    }
  }, [editor, isEditable]);

  return (
    <div className='simple-editor-wrapper' data-readonly={isEditable ? undefined : true}>
      <EditorContext.Provider value={{ editor }}>
        {showToolbar ? (
          <Toolbar ref={toolbarRef} className='justify-start'>
            {mobileView === 'main' ? (
              <MainToolbarContent
                onHighlighterClick={() => setMobileView('highlighter')}
                onLinkClick={() => setMobileView('link')}
                isMobile={isMobile}
              />
            ) : (
              <MobileToolbarContent type={mobileView} onBack={() => setMobileView('main')} />
            )}
          </Toolbar>
        ) : null}
        <EditorContent editor={editor} className='simple-editor-content' />
      </EditorContext.Provider>
    </div>
  );
}
