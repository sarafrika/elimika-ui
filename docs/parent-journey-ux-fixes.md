# Parent journey UX audit fixes

Source: `Elimika-Parent-Journey-UX-Report.pdf` (staging walkthrough, 18 December 2026).

This report separates the audit findings that have working frontend changes from items that still depend on identity-provider, backend, or product-data work. The parent enrollment implementation follows the linked-child model: a parent pays, and the selected child remains the learner on the enrollment.

## Changes made

### #6 — Child gender options

The child identity form now offers only **Male** and **Female**. Its validation schema accepts the same two values, so a value outside the available choices cannot pass client validation. This change is scoped to the child form as requested; it does not alter adult registration gender choices. See `src/features/guardians/ChildIdentityFields.tsx` and `src/features/guardians/validation.ts`.

### #8 — Parent onboarding label and expectations

The account-type selector uses “Continue: add your child” for the parent path, so the action names the next step. The add-child page explains that linking the first child creates the parent profile and that setting up the child’s independent sign-in can wait. See `src/features/onboarding/components/AccountTypeSelector.tsx` and `src/features/onboarding/forms/ParentOnboardingForm.tsx`.

### #9 — Skip approval waiting when already approved

After a child is linked during onboarding, the form invalidates stale account-status data and reads the refreshed status. If the parent domain is already approved, it routes directly to the parent overview and shows an approval success toast. If approval is still pending, it keeps the awaiting-approval route. The add-child form used from an existing parent dashboard continues returning to Family Hub. See `src/features/onboarding/forms/ParentOnboardingForm.tsx`.

### #10 — Linked-child card wording and age

Linked-child cards describe the child as a linked learner, label the relationship from the parent’s perspective (“You: …”), and explain that child sign-in is optional. They show the child’s age when a date of birth is present. The guardian response parser recognizes both `dob` and `date_of_birth`, so either supported field can supply the date. See `app/dashboard/parent/overview/_components/LinkedChildrenCard.tsx` and `services/guardian/index.ts`.

### #11 — Parent enrollment, cart, and payment

Parent course pages can open available classes without requiring a student profile. On the class enrollment page, the parent chooses an active linked child; the chosen child’s student UUID is used for eligibility checks and is attached to the cart line. The parent stays the purchaser and payer.

The dashboard top bar now exposes a cart icon to parents. The shared cart page loads the signed-in user’s saved cart without a student-only role gate, identifies the linked child on each parent cart line when that child is known, and lets the parent remove lines. If a parent cart line has no child UUID, the page prevents proceeding and directs the parent to add the class again for a child. Checkout also blocks such lines and repeats class eligibility checks using the UUID carried in each cart item. Payment completion and unpaid-order navigation return parents to parent billing/course pages; free completion returns to the parent overview.

The “Enroll” and “Go to my class” actions in the course class picker are now functional for students: enrollment opens the selected class’s enrollment route, while an existing enrollment opens that class in the student learning area. Closed classes show a disabled “Enrollment closed” action. See `src/features/dashboard/courses/components/CourseRecordRouteActions.tsx`, `src/features/dashboard/courses/pages/ClassEnrollmentPage.tsx`, `src/features/dashboard/courses/enrollment/join-data.ts`, `src/features/dashboard/components/dashboard-top-bar.tsx`, `app/dashboard/cart/page.tsx`, `src/features/checkout/checkout-page.tsx`, `src/features/checkout/payment-results.tsx`, `src/features/course-record/blocks/ClassesTab.tsx`, and `src/features/course-record/CourseRecordPage.tsx`.

### #13 — Empty class action (partial)

When the catalogue knows a course has zero available classes, the class action is disabled and says “No classes yet” instead of offering a dead path. See `src/features/dashboard/courses/shared/_components/CoursesCatalogCard.tsx` and `StudentCoursesCard.tsx`.

### #14 — Age-aware parent course suggestions (partial)

The parent overview calculates age from the selected linked child’s date of birth. Both recommendation rails use a batched course lookup to compare the child’s age with each course’s lower and upper age limits. Parents can switch to “Show all ages.” If the API does not provide the child’s birth date or a course’s age limits, the recommendation is retained rather than incorrectly hidden. See `app/dashboard/parent/overview/_components/ParentOverviewContent.tsx` and `src/features/recommendations/course-recommendation-rail.tsx`.

## Not completed and why

| Finding | Remaining work | Why it cannot be completed in this UI update |
| --- | --- | --- |
| #1 Homepage parent sign-up | A working parent account creation entry point | The account-creation backend and identity provider do not expose a parent registration path. Adding a homepage link alone would direct parents to a flow that cannot create the requested account. |
| #2 Branded sign-in | Apply branding to the observed sign-in page | The sign-in page is hosted by the Sarafrika Keycloak realm. Its theme and auth hostname are configured outside this repository and need an identity-provider deployment. |
| #3 Shorter registration and role choice | Change the registration flow observed in the audit | That flow belongs to the external sign-in system. The in-repo legacy account form calls a different API and has no parent account role, so changing it would not change the tested flow. |
| #4 Phone normalization | Canonical phone acceptance and E.164 storage | The frontend can collect a country code, but canonical validation and storage need support in the account/identity API. The registration tested by the audit is external to this repository. |
| #5 Registration validation feedback | Change password policy and disabled registration feedback | These behaviors belong to the external identity-provider form shown in the audit and cannot be corrected from this UI repository. |
| #6 Adult registration gender options | Align the adult registration form with the externally observed registration | The child form is fixed to Male/Female, but the adult registration page from the audit is hosted by the identity provider. Its available options require an identity-provider change. |
| #7 Verification resumes the journey | Same-tab verification, code entry, or automatic return after verification | This requires Keycloak action-token or auth-service support. The frontend has no verification-status endpoint for the external registration flow. |
| #11 Confirm persisted parent enrollment end to end | Verify the deployed API carries the child UUID from cart through order, payment, and enrollment | The UI now uses the generated cart-line `student_uuid` contract and enforces child-specific eligibility. A staging transaction is still needed to confirm the deployed backend persists that UUID throughout checkout and payment. Server-side guardian authorization must remain authoritative. |
| #12 Consistent course, class, and checkout prices | Establish one backend source of truth for displayed and charged prices | The audit reports different course, class, and checkout amounts. The UI receives distinct course-level and class-level price fields, and checkout charges the cart amount. Hiding one amount would not reconcile the actual order total; the catalogue and checkout APIs need consistent pricing data. |
| #13 Per-child “Notify me” | Save interest and notify a parent when a class opens | The UI can remove the dead action when no classes are available, but the API has no subscription endpoint. This feature needs backend support for child targeting, consent, duplicate handling, and notification delivery. |
| #14 Enforce age filtering when source data is missing | Guarantee learner birth date and course age bounds in API responses | Filtering works when those values are returned. The guardian response does not guarantee a date of birth and recommendation responses do not themselves include age limits, so the client uses a batched course lookup and keeps courses when required data is still absent. The API should guarantee the fields for complete enforcement. |
| #15 Content and test-data cleanup | Correct misspellings, test records, biographies, and currency labels at source | These are product and publication data issues. No corrected source records or test-data review controls were supplied, and changing text in this frontend would not correct the underlying catalogue data. |

## Verification

Build, lint, typecheck, and tests were not run for this report update. An authenticated staging transaction and interactive browser walkthrough remain outstanding. Earlier in this work, lint passed; a build attempt could not start because the environment had Node.js 18.20.4 while the installed Next.js version requires Node.js 20.9 or newer.
