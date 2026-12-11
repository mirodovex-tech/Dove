"use client"
// Bounce Loader (Copy): made with Swishy (https://swishy.ai/templates/bounce-loader-copy)
// Three ink dots hopping one after another on a pale grey stage: each sits a little squashed, springs up its own height, rounds out at the top and drops back, a seventh of a second behind the last. Round or square.
// Canvas 1920x1080, 30fps, 180 frames (loops). Runtime: @/lib/swishy-motion
// Swishy Template Licence v1: free for commercial use in your own products; do not resell or redistribute as a template pack.
import * as React from "react"
import { BounceLoaderCopyImpl } from "./bounce-loader-copy.scene"

export interface BounceLoaderCopyProps {
  /** Background. Default: "#edf162" */
  backgroundColor?: string
  /** Ink. Default: "#17181a" */
  inkColor?: string
  /** Shape. Default: "round" */
  shape?: "round" | "square"
  /** Speed. Default: 1 */
  speed?: number
  /** Size. Default: 1 */
  size?: number
  /** Demo loops per clip. Default: 1 */
  cycles?: number
  /** Font. Default: "Inter" */
  fontFamily?: string
  /** "contain" keeps the 1920x1080 canvas and scales it; "fill" lays the scene out at the container size */
  fit?: "contain" | "fill"
  loop?: boolean
  autoplay?: boolean
  /** Drive the frame yourself (e.g. from scroll); disables the clock */
  frame?: number
  /** Load the scene's Google Fonts automatically (default true) */
  loadFonts?: boolean
  className?: string
  style?: React.CSSProperties
}

export function BounceLoaderCopy(props: BounceLoaderCopyProps) {
  return <BounceLoaderCopyImpl {...props} />
}

export default BounceLoaderCopy
