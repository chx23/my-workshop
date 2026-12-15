import { createContext, useContext } from 'react';

/** What a scene may want to know about the moment it is shown in. */
export interface Story {
  /** The camera has pushed in on part of the live game: captions make room. */
  readonly zoomed: boolean;
  /** The segment we just came from by stepping forward, for hand-over animations; null after a jump or going back. */
  readonly from: string | null;
}

export const StoryContext = createContext<Story>({ zoomed: false, from: null });
export const useStory = () => useContext(StoryContext);
