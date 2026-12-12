import { describe, expect, it } from 'vitest';

import {
  cleanForSpeech,
  replyToSpokenText,
  splitSentences,
} from '../src/integrations/ai/speech.js';

describe('splitSentences', () => {
  it('splits a reply into sentences in listening order', () => {
    expect(splitSentences('Alpha done. Beta done. Gamma done.')).toEqual([
      'Alpha done.',
      'Beta done.',
      'Gamma done.',
    ]);
  });

  it('keeps decimals inside their sentence', () => {
    expect(splitSentences('You hit 3.5 hours today. Nice run.')).toEqual([
      'You hit 3.5 hours today.',
      'Nice run.',
    ]);
  });

  it('merges a tiny fragment forward instead of speaking it alone', () => {
    expect(splitSentences('Ready? Let us go! You earned it.')).toEqual([
      'Ready? Let us go!',
      'You earned it.',
    ]);
  });

  it('bounds an unpunctuated run of text', () => {
    const parts = splitSentences('word '.repeat(120), 60);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 66)).toBe(true);
  });

  it('returns nothing for blank input', () => {
    expect(splitSentences('   ')).toEqual([]);
  });

  it('still speaks text that has no terminal punctuation', () => {
    expect(splitSentences('A single line with no stop')).toEqual([
      'A single line with no stop',
    ]);
  });
});

describe('cleanForSpeech', () => {
  it('strips urls so they are never read aloud', () => {
    expect(cleanForSpeech('See https://example.com/a now')).toBe('See now');
  });

  it('strips markdown emphasis', () => {
    expect(cleanForSpeech('**Bold** move')).toBe('Bold move');
  });

  it('turns a colon into a spoken pause', () => {
    expect(cleanForSpeech('Steps: read, write')).toBe('Steps, read, write');
  });

  it('expands compact duration notation', () => {
    expect(cleanForSpeech('Walk 10m today')).toContain('10 minutes');
  });
});

describe('replyToSpokenText', () => {
  it('reads the dove_message and the checklist items', () => {
    const spoken = replyToSpokenText([
      { type: 'dove_message', title: 'Morning', body: 'You are at 2 of 3 habits.' },
      {
        type: 'task_checklist',
        title: 'Today',
        body: 'One left.',
        items: ['Read 20 pages', 'Walk 10 minutes'],
      },
    ]);
    expect(spoken).not.toContain('Morning');
    expect(spoken).toContain('You are at 2 of 3 habits.');
    expect(spoken).toContain('Read 20 pages');
  });

  it('skips card types that have nothing to say', () => {
    expect(replyToSpokenText([{ type: 'unknown_card' }])).toBe('');
  });

  it('handles null items without crashing', () => {
    expect(() =>
      replyToSpokenText([{ type: 'task_checklist', title: 'T', body: 'B', items: null }]),
    ).not.toThrow();
  });
});
