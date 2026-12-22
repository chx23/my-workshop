import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { isCorrect, slotOf, type Quiz, type QuizQuestion } from '../levels/quiz.ts';

/**
 * Which question lies on the reading desk. The desk in the room and the strip below it are two
 * views of the same slip, so they share this and nothing else.
 */
const useOpen = create<Record<string, string>>(() => ({}));

export const solved = (q: QuizQuestion, quiz: Quiz) => slotOf(quiz, q.id).locked && isCorrect(q, slotOf(quiz, q.id).value);
export const nextOpen = (questions: readonly QuizQuestion[], quiz: Quiz) => questions.find((q) => !solved(q, quiz)) ?? questions[questions.length - 1];

export function useAsk(questions: readonly QuizQuestion[], quiz: Quiz) {
  const key = questions[0].id;
  const id = useOpen((s) => s[key]);
  const question = questions.find((q) => q.id === id) ?? nextOpen(questions, quiz);
  // the slip follows whoever is writing, also when that is the demonstration
  const last = useRef(quiz);
  useEffect(() => {
    if (last.current === quiz) return;
    const changed = questions.find((q) => slotOf(quiz, q.id) !== slotOf(last.current, q.id));
    last.current = quiz;
    if (changed) useOpen.setState({ [key]: changed.id });
  }, [quiz, questions, key]);
  return { question, open: (to: string) => useOpen.setState({ [key]: to }) };
}
