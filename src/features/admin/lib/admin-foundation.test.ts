import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySearchState,
  booleanParam,
  enumParam,
  numberParam,
  stringParam,
  withPageReset,
} from '@/lib/search-state';
import { adminRoutes } from './admin-routes';
import { buildConfirm, confirmEffects } from './confirm-effects';
import { mergeUserBody } from './user-body';

test('admin routes carry the segment and drop empty filters', () => {
  assert.equal(adminRoutes.overview(), '/dashboard/admin/overview');
  assert.equal(adminRoutes.inbox(), '/dashboard/admin/inbox');
  assert.equal(adminRoutes.inbox('documents'), '/dashboard/admin/inbox?type=documents');
  assert.equal(
    adminRoutes.inbox('documents', 'doc-1'),
    '/dashboard/admin/inbox?type=documents&item=doc-1'
  );
  assert.equal(
    adminRoutes.people({ q: '', role: 'instructor' }),
    '/dashboard/admin/people?role=instructor'
  );
});

test('a person link defaults to the overview tab and can open review mode', () => {
  assert.equal(adminRoutes.person('u-1'), '/dashboard/admin/people/u-1?tab=overview');
  assert.equal(
    adminRoutes.person('u-1', 'verification', { queue: 'documents', item: 'doc-9' }),
    '/dashboard/admin/people/u-1?tab=verification&review=documents&item=doc-9'
  );
});

test('platform routes keep their nested segments', () => {
  assert.equal(adminRoutes.categories(), '/dashboard/admin/platform/categories');
  assert.equal(adminRoutes.rules({ rule: 'new' }), '/dashboard/admin/platform/rules?rule=new');
  assert.equal(adminRoutes.config('difficulty'), '/dashboard/admin/platform/config?tab=difficulty');
  assert.equal(
    adminRoutes.messages('payment_received'),
    '/dashboard/admin/platform/messages?template=payment_received'
  );
});

test('search params parse with fallbacks and serialise away defaults', () => {
  const role = enumParam(['all', 'instructor'] as const, 'all');
  assert.equal(role.parse('instructor'), 'instructor');
  assert.equal(role.parse('nonsense'), 'all');
  assert.equal(role.serialise('all'), undefined);
  assert.equal(role.serialise('instructor'), 'instructor');

  assert.equal(numberParam(0).parse('3'), 3);
  assert.equal(numberParam(0).parse('abc'), 0);
  assert.equal(numberParam(0).serialise(0), undefined);
  assert.equal(stringParam().parse(null), '');
  assert.equal(booleanParam().parse('true'), true);
});

test('applying a patch removes undefined parameters', () => {
  const next = applySearchState(new URLSearchParams('q=kevin&page=3'), {
    q: undefined,
    status: 'active',
  });
  assert.equal(next.toString(), 'page=3&status=active');
});

test('changing a filter resets paging but paging itself does not', () => {
  assert.deepEqual(withPageReset({ q: 'kevin' }), { q: 'kevin', page: undefined });
  assert.deepEqual(withPageReset({ page: '4' }), { page: '4' });
});

test('every confirm action names the subject and states real effects', () => {
  for (const action of Object.keys(confirmEffects) as Array<keyof typeof confirmEffects>) {
    const content = buildConfirm(action, {
      name: 'Kevin Otieno',
      detail: 'teaching certificate',
      confirmValue: 'kotieno',
    });
    assert.ok(
      content.title.includes('Kevin Otieno') || content.title.includes('teaching certificate'),
      `${action} names what it acts on`
    );
    assert.ok(content.title.endsWith('?'), `${action} asks a question`);
    assert.ok(content.effects.length > 0, `${action} lists what happens`);
    assert.ok(content.confirmLabel.length > 0, `${action} labels its button`);
  }
});

test('destructive actions ask the admin to type the record name', () => {
  const content = buildConfirm('deactivateAccount', {
    name: 'Kevin Otieno',
    confirmValue: 'kotieno',
  });
  assert.equal(content.tone, 'danger');
  assert.equal(content.typeToConfirm, 'kotieno');
});

test('actions the API does not fully perform carry a warning', () => {
  const deactivate = buildConfirm('deactivateAccount', { name: 'Kevin Otieno' });
  assert.ok(deactivate.warnings?.some(warning => warning.includes('already open')));
});

test('a user save merges onto the loaded record and always sends active', () => {
  const loaded = {
    uuid: 'u-1',
    first_name: 'Kevin',
    last_name: 'Otieno',
    email: 'kevin@example.com',
    username: 'kotieno',
    active: true,
    keycloak_id: 'kc-1',
    user_no: 'EL-001',
  } as Parameters<typeof mergeUserBody>[0];

  const saved = mergeUserBody(loaded, { first_name: 'Kev', middle_name: undefined });

  assert.equal(saved.first_name, 'Kev');
  assert.equal(saved.last_name, 'Otieno', 'untouched fields survive');
  assert.equal(saved.keycloak_id, 'kc-1', 'fields the form never shows survive');
  assert.equal(saved.active, true, 'active is always sent');
});

test('a user save never deactivates by omission', () => {
  const loaded = { uuid: 'u-2', first_name: 'A', last_name: 'B' } as Parameters<
    typeof mergeUserBody
  >[0];
  assert.equal(mergeUserBody(loaded, {}).active, true);
  assert.equal(mergeUserBody({ ...loaded, active: false }, {}).active, false);
  assert.equal(mergeUserBody(loaded, { active: false }).active, false);
});

test('organisation review confirmations describe persisted application and document decisions', () => {
  const reject = buildConfirm('rejectOrganisation', { name: 'Academy' });
  assert.ok(reject.effects.some(effect => effect.includes('REJECTED')));
  assert.ok(reject.effects.some(effect => effect.includes('saved')));
  const changes = buildConfirm('requestOrganisationChanges', { name: 'Academy' });
  assert.ok(changes.effects.some(effect => effect.includes('CHANGES_REQUESTED')));
  assert.ok(changes.effects.some(effect => effect.includes('every flagged document')));
});
