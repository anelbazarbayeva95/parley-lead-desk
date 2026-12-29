import { PROMPT } from './prompt';

export type LeadStatus = 'qualifying' | 'qualified' | 'not_a_fit';

export interface Lead {
  status: LeadStatus;
  reason?: string;
  owns_home?: boolean;
  home_type?: string;
  state?: string;
  monthly_bill?: number;
  roof?: string;
  timeline?: string;
  name?: string;
  phone?: string;
  callback_window?: string;
}

export const EMPTY_LEAD: Lead = { status: 'qualifying' };

export const FIRST_MESSAGE =
  'Thanks for calling Sunfield Solar. This is Sunline, an AI assistant. Are you calling about solar for your home?';

// The assistant is sent inline with each call, so this repo is the single
// source of truth for how Sunline behaves in the app.
export const assistant = {
  name: 'Sunline (lead desk)',
  firstMessage: FIRST_MESSAGE,
  firstMessageMode: 'assistant-speaks-first',
  model: {
    provider: 'openai',
    model: 'gpt-4.1',
    messages: [{ role: 'system', content: PROMPT }],
    tools: [
      { type: 'endCall' },
      {
        // No server URL: the call is delivered to the browser as a
        // `tool-calls` message and handled in useCall.ts.
        type: 'function',
        async: true,
        function: {
          name: 'update_lead',
          description:
            'Update the lead card on the caller\'s screen. Call it whenever a fact about the lead is learned or corrected. Send only new or changed fields.',
          parameters: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['qualifying', 'qualified', 'not_a_fit'] },
              reason: { type: 'string', description: 'Short reason for the status, in plain words.' },
              owns_home: { type: 'boolean' },
              home_type: { type: 'string', description: 'For example: single-family house, condo, apartment.' },
              state: { type: 'string', description: 'US state the home is in.' },
              monthly_bill: { type: 'number', description: 'Average monthly electric bill in dollars.' },
              roof: { type: 'string', description: 'Roof age or condition as the caller described it.' },
              timeline: { type: 'string' },
              name: { type: 'string' },
              phone: { type: 'string', description: 'Callback number, digits only with spaces.' },
              callback_window: { type: 'string', description: 'For example: Tuesday morning.' },
            },
          },
        },
        // Empty request-start content keeps the agent from saying a filler line.
        messages: [{ type: 'request-start', content: '' }],
      },
    ],
  },
  voice: { provider: 'vapi', voiceId: 'Elliot' },
} as const;
