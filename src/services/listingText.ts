import type { ListingPreview } from './types';

export function parsePrice(value: string): number | undefined {
  const cleaned = value.replace(/[^\d.,]/g, '');
  if (!cleaned) return undefined;
  const decimal = /[.,]\d{1,2}$/.exec(cleaned)?.index;
  const normalized =
    decimal === undefined
      ? cleaned.replace(/[.,]/g, '')
      : `${cleaned.slice(0, decimal).replace(/[.,]/g, '')}.${cleaned.slice(decimal + 1)}`;
  const price = Number(normalized);
  return Number.isFinite(price) && price >= 0 ? price : undefined;
}

export function extractListingText(raw: string, sourceUrl?: string): ListingPreview {
  const content = raw.trim().slice(0, 20000);
  const capture = (pattern: RegExp) => pattern.exec(content)?.[1]?.trim();
  const rent = capture(
    /(?:warmmiete|gesamtmiete|monthly total(?: rent)?|total(?: monthly)? rent|all[- ]inclusive rent)\s*[:=]?\s*(?:€|EUR)?\s*([\d.,]+)\s*(?:€|EUR)?/i,
  );
  const size = capture(
    /(?:zimmergr[oößs]+e|room size|room area)\s*[:=]?\s*([\d.,]+)\s*(?:m²|m2|sqm)?/i,
  );
  const title = capture(/^(?:title|titel)\s*:\s*(.+)$/im);
  const address = capture(/^(?:address|adresse)\s*:\s*(.+)$/im);
  const neighborhood = capture(/^(?:neighbou?rhood|stadtteil)\s*:\s*(.+)$/im);
  const imageMatches = content.match(
    /https?:\/\/[^\s<>"')\]]+\.(?:jpe?g|png|webp|avif)(?:\?[^\s<>"')\]]*)?/gi,
  );
  const images = Array.from(
    new Set(
      (imageMatches ?? []).filter(
        (url) =>
          !/(?:^|[/._-])(logo|icon|favicon|avatar|no_avatar|profile_pic|user_image|sprite|pixel|badge|placeholder|1x1)(?:[/._-]|$)/i.test(
            url,
          ),
      ),
    ),
  ).slice(0, 12);
  return {
    provider: 'pasted text',
    fields: {
      ...(title ? { title } : {}),
      ...(address ? { address } : {}),
      ...(neighborhood ? { neighborhood } : {}),
      ...(rent && parsePrice(rent) ? { rent: parsePrice(rent) } : {}),
      ...(size && parsePrice(size) ? { size: parsePrice(size) } : {}),
      ...(images.length ? { images } : {}),
      notes: content,
      ...(sourceUrl ? { sourceUrl } : {}),
    },
    warnings: [
      'Review the extracted values before saving. Only explicitly labeled total rent and room size are filled automatically.',
      'Choose or confirm the room’s location on the map. Household composition is left for you to enter.',
    ],
  };
}
