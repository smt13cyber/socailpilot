import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export type AiAssistantMode =
  | 'generate_caption'
  | 'generate_hashtags'
  | 'post_ideas'
  | 'rewrite_caption'
  | 'improve_grammar'
  | 'content_calendar'
  | 'suggest_topics';

export interface AiGenerationInput {
  mode: AiAssistantMode;
  topic: string;
  platform: string;
  language: string;
  tone: string;
  targetAudience: string;
  existingDraft?: string;
}

export interface AiGenerationOutput {
  caption: string;
  hashtags: string[];
  suggestedCta: string;
  ideas: Array<{ title: string; angle: string; caption: string; hashtags: string[]; cta: string }>;
  calendarEntries: Array<{ day: string; platform: string; topic: string; caption: string; hashtags: string[]; cta: string }>;
}

const MODE_INSTRUCTIONS: Record<AiAssistantMode, string> = {
  generate_caption: 'Write a high-converting social media caption, relevant hashtags, and a clear call to action.',
  generate_hashtags: 'Generate a curated set of high-signal, niche-relevant hashtags plus a supporting caption and CTA.',
  post_ideas: 'Generate 4 distinct post ideas in the ideas array with title, angle, full caption, hashtags, and CTA, plus a primary caption.',
  rewrite_caption: 'Rewrite the provided draft to match the requested tone, platform constraints, and target audience.',
  improve_grammar: 'Fix grammar, clarity, rhythm, and punctuation in the provided draft while preserving the original intent.',
  content_calendar: 'Create a 5-day structured content calendar in calendarEntries with day labels, topic, platform, caption, hashtags, and CTA.',
  suggest_topics: 'Suggest 5 strategic content topics in the ideas array tailored to the target audience and platform.',
};

export async function generateSocialContent(input: AiGenerationInput): Promise<AiGenerationOutput> {
  if (!process.env['GEMINI_API_KEY']) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  const prompt = [
    `Mode: ${input.mode} — ${MODE_INSTRUCTIONS[input.mode]}`,
    `Topic: ${input.topic}`,
    `Platform: ${input.platform}`,
    `Language: ${input.language}`,
    `Tone: ${input.tone}`,
    `Target Audience: ${input.targetAudience}`,
    input.existingDraft ? `Existing Draft:\n${input.existingDraft}` : '',
    'Respond strictly with valid JSON matching the requested schema.',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: prompt,
    system_instruction:
      'You are an experienced social media strategist for SocialPilot. Produce natural, authentic, platform-appropriate copy without generic filler or clichés. Always write in the requested language.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          caption: { type: 'string', description: 'Primary generated or refined social media caption.' },
          hashtags: {
            type: 'array',
            items: { type: 'string' },
            description: 'List of relevant hashtags starting with #.',
          },
          suggestedCta: { type: 'string', description: 'Concise suggested call to action.' },
          ideas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                angle: { type: 'string' },
                caption: { type: 'string' },
                hashtags: { type: 'array', items: { type: 'string' } },
                cta: { type: 'string' },
              },
              required: ['title', 'angle', 'caption', 'hashtags', 'cta'],
            },
          },
          calendarEntries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'string' },
                platform: { type: 'string' },
                topic: { type: 'string' },
                caption: { type: 'string' },
                hashtags: { type: 'array', items: { type: 'string' } },
                cta: { type: 'string' },
              },
              required: ['day', 'platform', 'topic', 'caption', 'hashtags', 'cta'],
            },
          },
        },
        required: ['caption', 'hashtags', 'suggestedCta', 'ideas', 'calendarEntries'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  return JSON.parse(rawText) as AiGenerationOutput;
}
