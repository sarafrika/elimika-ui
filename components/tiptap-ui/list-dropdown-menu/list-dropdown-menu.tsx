'use client';

import { ChevronDownIcon } from '@/components/tiptap-icons/chevron-down-icon';
import { ListIcon } from '@/components/tiptap-icons/list-icon';
import { ListOrderedIcon } from '@/components/tiptap-icons/list-ordered-icon';
import { ListTodoIcon } from '@/components/tiptap-icons/list-todo-icon';
import { Button } from '@/components/tiptap-ui-primitive/button';
import type { ListType } from '@/components/tiptap-ui/list-button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTiptapEditor } from '@/hooks/use-tiptap-editor';

export function ListDropdownMenu({
  types = ['bulletList', 'orderedList', 'taskList'],
}: {
  types?: ListType[];
  portal?: boolean;
}) {
  const { editor } = useTiptapEditor();
  if (!editor?.isEditable) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type='button'
          data-style='ghost'
          aria-label='List options'
          tooltip='Lists'
          aria-haspopup='menu'
        >
          <ListIcon className='tiptap-button-icon' />
          <ChevronDownIcon className='tiptap-button-dropdown-small' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start'>
        <DropdownMenuLabel>Lists</DropdownMenuLabel>
        {types.includes('bulletList') ? (
          <DropdownMenuItem onSelect={() => editor.chain().focus().toggleBulletList().run()}>
            <ListIcon className='size-4' />
            Bullet list
          </DropdownMenuItem>
        ) : null}
        {types.includes('orderedList') ? (
          <DropdownMenuItem onSelect={() => editor.chain().focus().toggleOrderedList().run()}>
            <ListOrderedIcon className='size-4' />
            Numbered list
          </DropdownMenuItem>
        ) : null}
        {types.includes('taskList') ? (
          <DropdownMenuItem
            onSelect={() => editor.chain().focus().toggleList('taskList', 'taskItem').run()}
          >
            <ListTodoIcon className='size-4' />
            Task list
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
