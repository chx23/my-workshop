import { createContext, useContext, useEffect, useState } from 'react';
import { pilot, type Pilot } from '../pilot/pilot.ts';

/** What a scene may want to know about the moment it is shown in. */
export interface Story {
  /** The script has finished driving the game to this beat (and the speaker has not taken over). */
  readonly ready: boolean;
}

export const StoryContext = createContext<Story>({ ready: false });
export const useStory = () => useContext(StoryContext);

/** A value read off the running game again and again, so what the talk says is what the game shows. */
export function useGame<T extends string | number | boolean>(read: (p: Pilot) => T, first: T): T {
  const [value, set] = useState<T>(first);
  useEffect(() => {
    const look = () => {
      try {
        set(read(pilot));
      } catch {
        // the game is between two pages: keep the last reading
      }
    };
    look();
    const t = window.setInterval(look, 80);
    return () => window.clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return value;
}
