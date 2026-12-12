"use client"
// Morphing Line Face (Copy): made with Swishy (https://swishy.ai/templates/morphing-line-face-copy)
// A minimal line-drawn face on bold yellow cycles through moods: a wide-eyed stare, a suspicious squint and a sly sideways smirk, with every brow, pupil, eyelid and mouth stroke morphing smoothly and a quick blink in between. Mascots and playful brand loops.
// Canvas 1080x1920, 30fps, 660 frames (loops). Runtime: @/lib/swishy-motion
// Swishy Template Licence v1: free for commercial use in your own products; do not resell or redistribute as a template pack.
import * as React from "react"
import { MorphingLineFaceCopyImpl } from "./morphing-line-face-copy.scene"

export interface MorphingLineFaceCopyProps {
  /** Background. Default: "#f7ff6e" */
  backgroundColor?: string
  /** Lines. Default: "#0a0a0a" */
  inkColor?: string
  /** Face size. Default: 1 */
  faceSize?: number
  /** Line weight. Default: 1 */
  lineWeight?: number
  /** Size. Default: 1 */
  size?: number
  /** Demo loops per clip. Default: 1 */
  cycles?: number
  /** Font. Default: "Inter" */
  fontFamily?: string
  /** Scale. Default: 1 */
  scale?: number
  /** Animation Speed. Default: 1 */
  animationSpeed?: number
  /** "contain" keeps the 1080x1920 canvas and scales it; "fill" lays the scene out at the container size */
  fit?: "contain" | "fill"
  loop?: boolean
  autoplay?: boolean
  /** Drive the frame yourself (e.g. from scroll); disables the clock */
  frame?: number
  /** Load the scene's Google Fonts automatically (default true) */
  loadFonts?: boolean
  /**
   * How shut the eyes are right now, 0 open to 1 closed.
   *
   * Added for Dove: the template's own blink fires twice in a 660-frame loop
   * and nowhere else, so the face could not blink when something happened. This
   * blends on top of the authored blink, so the original loop still blinks
   * exactly where it always did.
   */
  blinkAmount?: number
  /** Custom drawing dials; blinking and speech still run independently. */
  expression?: Readonly<Partial<Record<string, number>>>
  /** Direct aligned speech; bypasses the template mouth oscillator. */
  mouth?: { openness: number; width: number; roundness: number }
  className?: string
  style?: React.CSSProperties
}

export function MorphingLineFaceCopy(props: MorphingLineFaceCopyProps) {
  return <MorphingLineFaceCopyImpl {...props} />
}

export default MorphingLineFaceCopy
