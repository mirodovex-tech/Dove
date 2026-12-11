"use client";
import type { ComponentType } from "react";
import { KineticHeadline as KineticHeadline } from "./src/components/motion/kinetic-headline";
import { buildSceneLibraryMap } from "./src/components/video/scene-library-map";
export const library = buildSceneLibraryMap([{"name":"KineticHeadline","asset":"motion/kinetic-headline","timed":true}], {"motion/kinetic-headline": KineticHeadline} as unknown as Record<string, ComponentType<Record<string, unknown>>>, {});
