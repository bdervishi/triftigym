"use client";

import { createContext, useContext } from "react";

/** True while an admin shows the portal with fictional sample data ("Vorführung"). */
export const PresentationContext = createContext(false);
export function usePresentation() { return useContext(PresentationContext); }
