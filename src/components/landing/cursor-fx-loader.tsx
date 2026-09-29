"use client";

// next/dynamic com ssr:false só é permitido dentro de um Client Component —
// page.tsx é Server Component, então o import client-only fica aqui.
import dynamic from "next/dynamic";

export const CursorFxLoader = dynamic(() => import("./cursor-fx").then((m) => m.CursorFx), { ssr: false });
