"use client"
// AI Chat Input: made with Swishy (https://swishy.ai/templates/uix-ai-chat-input)
// A white prompt pill on a pale grey stage, a grey placeholder and a round grey mic. Press it and it stretches into a box, wider and taller at once on one springy curve, and the toolbar arrives piece by piece: attach, the model (a small menu rises from it) and an effort step whose little bars fill as it steps Low, Medium, High. Type and the mic turns into a dark send arrow.
// Canvas 1920x1080, 30fps, 246 frames (loops). Runtime: @/lib/swishy-motion
// Swishy Template Licence v1: free for commercial use in your own products; do not resell or redistribute as a template pack.
import * as React from "react"
import { UixAiChatInputImpl } from "./uix-ai-chat-input.scene"

export interface UixAiChatInputProps {
  /** Background. Default: "#f1f1f1" */
  backgroundColor?: string
  /** Placeholder. Default: "Ask anything…" */
  placeholder?: string
  /** Typed. Default: "Plan three slow days in Porto" */
  prompt?: string
  /** Models. Default: "Nova 1, Nova 1 Mini, Nova 1 Pro" */
  models?: string
  /** Bounce. Default: 40 */
  bounce?: number
  /** Attach. Default: true */
  attach?: boolean
  /** Model menu. Default: true */
  pickModel?: boolean
  /** Effort. Default: true */
  pickEffort?: boolean
  /** Ink. Default: "#17181a" */
  inkColor?: string
  /** Box. Default: "#ffffff" */
  cardColor?: string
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

export function UixAiChatInput(props: UixAiChatInputProps) {
  return <UixAiChatInputImpl {...props} />
}

export default UixAiChatInput
