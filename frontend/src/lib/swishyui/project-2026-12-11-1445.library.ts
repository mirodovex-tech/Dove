"use client";
import type { ComponentType } from "react";
import { Button as Button } from "./src/components/ui/button";
import { Card as Card } from "./src/components/ui/card";
import { Input as Input } from "./src/components/ui/input";
import { Label as Label } from "./src/components/ui/label";
import { Text as Text } from "./src/components/ui/text";
import { buildSceneLibraryMap } from "./src/components/video/scene-library-map";
export const library = buildSceneLibraryMap([{"name":"Button","asset":"ui/button","timed":false},{"name":"Card","asset":"ui/card","timed":false},{"name":"Input","asset":"ui/input","timed":false},{"name":"Label","asset":"ui/label","timed":false},{"name":"Text","asset":"ui/text","timed":false}], {"ui/button": Button,"ui/card": Card,"ui/input": Input,"ui/label": Label,"ui/text": Text} as unknown as Record<string, ComponentType<Record<string, unknown>>>, {});
