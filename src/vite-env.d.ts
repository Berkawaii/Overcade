/// <reference types="vite/client" />

declare module 'virtual:chrono-audio' {
  export const AVAILABLE_CHRONO_TRACKS: Record<string, string>;
  export const AVAILABLE_CHRONO_SFX: Record<string, string>;
}

declare module 'virtual:vortex-audio' {
  export const AVAILABLE_VORTEX_TRACKS: Record<string, string>;
  export const AVAILABLE_VORTEX_SFX: Record<string, string>;
}

declare module 'virtual:strikebreaker-audio' {
  export const AVAILABLE_STRIKEBREAKER_TRACKS: Record<string, string>;
  export const AVAILABLE_STRIKEBREAKER_SFX: Record<string, string>;
}

declare module 'virtual:wyrmkebab-audio' {
  export const AVAILABLE_WYRMKEBAB_TRACKS: Record<string, string>;
  export const AVAILABLE_WYRMKEBAB_SFX: Record<string, string>;
}

declare module 'virtual:firedup-audio' {
  export const AVAILABLE_FIREDUP_TRACKS: Record<string, string>;
  export const AVAILABLE_FIREDUP_SFX: Record<string, string>;
}
