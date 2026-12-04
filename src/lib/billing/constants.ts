/** The one pack the test page sells (D573): ₹100 for 1,000 credits. */
export const TEST_PACK = { amountPaise: 10_000, credits: 1_000 } as const;

/** A plan unpaid this long is ended by the nightly check (Razorpay would keep raising unpaid
 *  invoices forever); Admin › Payments shows the day it ends. */
export const PAYMENT_DUE_END_DAYS = 30;

/** The owner's Usage page and its loading and error states: the app's wide page width (Home,
 *  a client's pages), with B's side column inside it (D597). */
export const USAGE_PAGE_CLASS = "mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6";

/** Credits Yuvabe gives from Admin expire this many days from today unless another day is picked. */
export const DEFAULT_GRANT_DAYS = 14;

/** The plan the owner's Plans page marks Popular and raises until another card is hovered.
 *  Matched by name, case ignored; a catalog without it shows no badge. Kept in code for now:
 *  Admin cannot set it (no database field), so renaming the plan in Admin drops the mark. */
export const POPULAR_PLAN_NAME = "Growth";
