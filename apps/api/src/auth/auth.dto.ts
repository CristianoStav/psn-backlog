import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class LinkAccountDto extends createZodDto(
  z.object({
    npsso: z
      .string()
      .trim()
      // Aceita o JSON inteiro colado da página ssocookie.
      .transform((v) => /"npsso"\s*:\s*"([^"]+)"/.exec(v)?.[1] ?? v)
      .pipe(z.string().regex(/^[A-Za-z0-9]{64}$/, 'O NPSSO tem 64 letras e números')),
  }),
) {}

export class PublicLoginDto extends createZodDto(
  z.object({
    onlineId: z
      .string()
      .trim()
      .regex(/^[A-Za-z][A-Za-z0-9_-]{2,15}$/, 'PSN ID inválido'),
  }),
) {}
