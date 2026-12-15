'use client';

import { ChevronDownIcon } from '@/components/tiptap-icons/chevron-down-icon';
import { HeadingIcon } from '@/components/tiptap-icons/heading-icon';
import { Button } from '@/components/tiptap-ui-primitive/button';
import type { Level } from '@/components/tiptap-ui/heading-button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTiptapEditor } from '@/hooks/use-tiptap-editor';

const HEADING_LEVELS: Level[] = [1, 2, 3, 4, 5, 6];

export function HeadingDropdownMenu({
  levels = HEADING_LEVELS,
}: {
  levels?: Level[];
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
          aria-label='Heading options'
          tooltip='Headings'
          aria-haspopup='menu'
        >
          <HeadingIcon className='tiptap-button-icon' />
          <ChevronDownIcon className='tiptap-button-dropdown-small' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start'>
        <DropdownMenuLabel>Text style</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => editor.chain().focus().setParagraph().run()}>
          Paragraph
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {levels.map(level => (
          <DropdownMenuItem
            key={level}
            onSelect={() => editor.chain().focus().setHeading({ level }).run()}
          >
            Heading {level}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
