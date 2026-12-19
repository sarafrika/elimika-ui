'use client';

import { useState } from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { GuardianLinkedStudent } from '@/services/guardian';
import { ChildSignInCard } from './ChildSignInCard';

const signInLabels = {
  NONE: 'Sign-in not set up',
  PENDING_EMAIL_CONFIRMATION: 'Waiting for confirmation',
  ACTIVE: 'Can sign in',
};

const accessLabels = {
  FULL: 'Full access',
  ACADEMICS: 'Academic progress only',
  ATTENDANCE: 'Attendance only',
};

export function LinkedChildrenCard({
  students,
  onSelect,
}: {
  students: GuardianLinkedStudent[];
  onSelect: (studentUuid: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your children ({students.length})</CardTitle>
        <CardDescription>
          Manage each child’s sign-in, or select a card to view their learning dashboard.
        </CardDescription>
      </CardHeader>

      <CardContent className='space-y-4'>
        <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
          {students.map(student => {
            const selected = selectedId === student.student_uuid;
            const relationship = student.relationship_type ?? student.relationship;
            const dob = student.dob ?? student.date_of_birth;
            const age = dob ? calculateAge(dob) : null;
            return (
              <Card
                key={student.student_uuid}
                className={cn(
                  'flex flex-col justify-between gap-0 overflow-hidden py-0',
                  selected && 'border-primary'
                )}
              >
                <Button
                  variant='ghost'
                  className='h-auto min-h-36 w-full flex-1 flex-col items-stretch justify-start gap-3 rounded-none rounded-t-xl p-4 text-left whitespace-normal hover:bg-primary/85'
                  aria-pressed={selected}
                  onClick={() => {
                    setSelectedId(student.student_uuid);
                    if (student.status === 'ACTIVE') onSelect(student.student_uuid);
                  }}
                >
                  <span className='flex items-center gap-3'>
                    <Avatar className='size-10 shrink-0'>
                      <AvatarFallback>
                        {student.student_name
                          .split(' ')
                          .filter(Boolean)
                          .map(part => part[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className='min-w-0 flex-1'>
                      <span className='block text-base font-semibold break-words'>
                        {student.student_name}
                      </span>
                      <span className='text-muted-foreground block text-xs'>
                        {age !== null ? `Age ${age} · Linked learner` : 'Linked learner'}
                        {student.grade_level ? ` · ${student.grade_level}` : ''}
                      </span>
                      {relationship ? (
                        <span className='text-muted-foreground block text-xs'>
                          You: {relationship.toLowerCase()}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className='flex flex-wrap gap-2'>
                    <Badge variant={student.status === 'ACTIVE' ? 'success' : 'secondary'}>
                      {student.status === 'ACTIVE' ? 'Active link' : 'Link pending'}
                    </Badge>
                    {student.sign_in_status && (
                      <Badge variant='outline'>{signInLabels[student.sign_in_status]}</Badge>
                    )}
                  </span>
                  <span className='text-muted-foreground block text-xs'>
                    {student.share_scope
                      ? accessLabels[student.share_scope]
                      : 'Access details unavailable'}
                  </span>
                  {student.sign_in_email && (
                    <span className='block text-sm break-all'>{student.sign_in_email}</span>
                  )}
                  {student.sign_in_status === 'NONE' ? (
                    <span className='text-muted-foreground block text-xs'>
                      Sign-in is optional for young learners.
                    </span>
                  ) : null}
                </Button>

                <div className='mt-auto px-4 pb-4 pt-2'>
                  <ChildSignInCard student={student} compact />
                </div>
              </Card>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function calculateAge(dob: string): number | null {
  const date = new Date(`${dob.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime()) || date > new Date()) return null;
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  if (
    today.getMonth() < date.getMonth() ||
    (today.getMonth() === date.getMonth() && today.getDate() < date.getDate())
  ) age--;
  return age;
}
