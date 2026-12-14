"use client"
// Floating Action Menu (Copy): made with Swishy (https://swishy.ai/templates/floating-action-menu-copy)
// A stack of round gradient action buttons folds down into the main button, which recentres, gets a tap, then deals the options back out upward one by one with a springy overshoot. Mobile UI and app navigation demos.
// Canvas 1080x1920, 30fps, 180 frames (loops). Runtime: @/lib/swishy-motion
// Swishy Template Licence v1: free for commercial use in your own products; do not resell or redistribute as a template pack.
import * as React from "react"
import { FloatingActionMenuCopyImpl } from "./floating-action-menu-copy.scene"

export interface FloatingActionMenuCopyProps {
  /** Background. Default: "#f6ebfd" */
  backgroundColor?: string
  /** Top button. Default: "#ffffff" */
  topColor?: string
  /** Main button. Default: "#ffffff" */
  mainColor?: string
  /** Icons. Default: "#7a3ee6" */
  iconColor?: string
  /** Button size. Default: 190 */
  buttonSize?: number
  /** Spacing. Default: 236 */
  spacing?: number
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
  className?: string
  style?: React.CSSProperties
}

export function FloatingActionMenuCopy(props: FloatingActionMenuCopyProps) {
  return <FloatingActionMenuCopyImpl {...props} />
}

export default FloatingActionMenuCopy
