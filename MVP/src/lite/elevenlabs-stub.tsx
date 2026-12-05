// Lite build: stands in for @elevenlabs/react so the bundle has no voice agent, WebRTC or network code.
import type { ReactNode } from 'react';
export function ConversationProvider({ children }: { children: ReactNode }) { return <>{children}</>; }
export function useConversation(_opts?: unknown) {
  return {
    status: 'disconnected' as 'disconnected' | 'connecting' | 'connected',
    isSpeaking: false,
    startSession: (_o?: unknown) => { throw new Error('lite'); },
    endSession: () => {},
    sendUserMessage: (_t: string) => {},
    sendContextualUpdate: (_t: string) => {},
  };
}
