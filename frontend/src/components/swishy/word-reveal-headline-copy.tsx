"use client"
// Word Reveal Headline (Copy): made with Swishy (https://swishy.ai/templates/word-reveal-headline-copy)
// A complete hero section: words rise from masks one by one, a marker sweeps across your keyword, then the subhead and button land.
// Canvas 1920x1080, 30fps, 180 frames (loops). Runtime: @/lib/swishy-motion
// Swishy Template Licence v1: free for commercial use in your own products; do not resell or redistribute as a template pack.
import * as React from "react"
import { WordRevealHeadlineCopyImpl } from "./word-reveal-headline-copy.scene"

export interface WordRevealHeadlineCopyProps {
  /** Font. Default: "Inter" */
  fontFamily?: string
  /** Show Nav. Default: true */
  showNav?: boolean
  /** Brand. Default: "Dove" */
  brandName?: string
  /** Nav Links. Default: "Product, Templates, Pricing, Docs" */
  navLinks?: string
  /** Nav Button. Default: "Sign in" */
  navCta?: string
  /** Headline. Default: "get ur life straight and work easire with dove" */
  headline?: string
  /** Keyword (word or phrase). Default: "dove" */
  keyword?: string
  /** Highlight. Default: "marker" */
  highlightStyle?: "marker" | "underline" | "color"
  /** Subhead. Default: "Plan your day, stay on top of what matters, and give every task a place to land." */
  subhead?: string
  /** Button. Default: "Get started" */
  ctaLabel?: string
  /** Link. Default: "See how it works" */
  secondaryLabel?: string
  /** Background. Default: "#f5f3ee" */
  backgroundColor?: string
  /** Text. Default: "#121212" */
  textColor?: string
  /** Highlight Colour. Default: "#d9ff45" */
  accentColor?: string
  /** Muted. Default: "#6b6a66" */
  mutedColor?: string
  /** Button Colour. Default: "#121212" */
  ctaColor?: string
  /** Button Text. Default: "#ffffff" */
  ctaTextColor?: string
  /** Headline Size. Default: 1 */
  headlineSize?: number
  /** Stagger. Default: 1 */
  stagger?: number
  /** Scale. Default: 1 */
  scale?: number
  /** Speed. Default: 1 */
  animationSpeed?: number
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

export function WordRevealHeadlineCopy(props: WordRevealHeadlineCopyProps) {
  return <WordRevealHeadlineCopyImpl {...props} />
}

export default WordRevealHeadlineCopy
