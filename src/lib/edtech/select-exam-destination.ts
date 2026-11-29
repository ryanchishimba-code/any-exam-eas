export type SelectExamDestination = "login" | "chooser" | "reactivate";

/**
 * Bare /select-exam shows the chooser. Switch mode does too.
 * A signed-in user with no app access still goes to reactivate.
 * Email confirmation does not change this destination.
 */
export function selectExamDestination(input: {
  signedIn: boolean;
  hasPreference: boolean;
  switchMode: boolean;
  hasAppAccess: boolean;
}): SelectExamDestination {
  if (!input.signedIn) return "login";
  if (input.hasPreference && !input.switchMode && !input.hasAppAccess) return "reactivate";
  return "chooser";
}
