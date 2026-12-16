import type { ToolDefinition } from './types.js';
export type ToolProfile = 'full' | 'read_only' | 'none';
// Positive list: a future mutating tool must not silently enter read-only mode.
const READ_ONLY = new Set([
  'list_connected_apps',
  'list_action_statuses',
  'search_email',
  'read_email',
  'list_calendar_events',
  'list_drive_files',
  'read_drive_file',
  'list_habits',
  'get_consistency_report',
  'suggest_free_slot',
  'get_habit_history',
  'study_workout_body_parts',
  'check_time_blocks',
  'convert_utc_time',
  'lookup_live_info',
]);

/** Conservative prompt/tool restriction, never an action-authorization classifier.
 * Explicit restrictions remove capabilities; unrecognised/ambiguous requests keep
 * the existing tool set and its permission/review checks. Code/double-quoted examples
 * do not themselves set the profile. No raw user text enters system guidance.
 */
export function toolProfileFor(message: string): ToolProfile {
  const text = message
    .replace(/```[\s\S]*?```/g, '')
    .replace(/"[^"\n]*"/g, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/[’‘]/g, "'");
  if (
    /\b(?:no tools|don'?t use (?:any )?tools|do not use (?:any )?tools|without (?:using )?tools)\b/i.test(
      text,
    )
  )
    return 'none';
  if (
    /\b(?:don'?t (?:save|change|send|create|execute)|do not (?:save|change|send|create|execute)|suggestions? only|draft only|read[ -]only|no (?:changes|actions)|nothing (?:saved|sent))\b/i.test(
      text,
    )
  )
    return 'read_only';
  const explanation =
    /^\s*(?:please\s+)?(?:explain|compare|teach me|what (?:is|are)|how (?:does|do)|why (?:does|do))\b/i.test(
      text,
    );
  const actionWords =
    /\b(?:save|change|send|create|execute|add|delete|remove|schedule|reschedule|mark|log|check off|undo|run|test demand)\b/i.test(
      text,
    );
  return explanation && !actionWords ? 'read_only' : 'full';
}
export function selectToolsForProfile(
  definitions: ToolDefinition[],
  profile: ToolProfile,
): ToolDefinition[] {
  return profile === 'none'
    ? []
    : profile === 'read_only'
      ? definitions.filter((d) => READ_ONLY.has(d.function.name))
      : definitions;
}
