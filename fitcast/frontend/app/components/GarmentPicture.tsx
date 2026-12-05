'use client';

import { useId } from 'react';
import { mediaUrl } from '../../lib/api';
import { itemHex } from '../../lib/labels';

const TEMPLATES: Record<string, number> = {
  TSHIRT: 176, SHIRT: 167, SWEATER: 164, HOODIE: 183, CARDIGAN: 165, BLAZER: 170, JACKET: 172, COAT: 156,
  PANTS: 160, JEANS: 160, SHORTS: 173, SKIRT: 171, DRESS: 180,
};
const HEX = /^#[0-9a-f]{6}$/i;

export function GarmentTemplate({ type, hex, label, className }: { type: string; hex: string; label?: string; className?: string }) {
  const filterId = 'gt' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const color = HEX.test(hex) ? hex : '#cccccc';
  const mid = TEMPLATES[type];
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const cls = `garment-template${className ? ` ${className}` : ''}`;
  if (!mid) {
    return (
      <svg className={cls} viewBox="0 0 100 100" {...a11y}>
        <g fill={color} stroke="#7f7f7f" strokeOpacity=".55" strokeWidth="1.2" strokeLinejoin="round">
          {type === 'SHOES' ? (
            <>
              <path d="M12 67 L14 44 Q15 37 22 37 L31 37 Q36 37 38 42 Q42 50 52 52 L67 55 Q85 58 90 66 L90 67 Z" />
              <rect x="9" y="66" width="83" height="10" rx="4" />
              <rect x="9" y="66" width="83" height="10" rx="4" fill="#000" fillOpacity=".22" stroke="none" />
            </>
          ) : (
            <>
              <path d="M37 40 Q37 23 50 23 Q63 23 63 40" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />
              <rect x="24" y="38" width="52" height="42" rx="7" />
            </>
          )}
        </g>
      </svg>
    );
  }
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / mid);
  return (
    <svg className={cls} viewBox="0 0 320 320" preserveAspectRatio="xMidYMid meet" {...a11y}>
      <filter id={filterId} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values={`${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`} />
      </filter>
      <g className="gt-edge"><image href={`/shop/${type.toLowerCase()}.webp`} width="320" height="320" filter={`url(#${filterId})`} /></g>
    </svg>
  );
}

type Pictured = { type: string; dominantColor: string; colorHex?: string | null; imageUrl: string | null };

export default function ItemPicture({ item, alt = '', className, lazy = false, draggable }: {
  item: Pictured; alt?: string; className?: string; lazy?: boolean; draggable?: boolean;
}) {
  if (item.imageUrl) {
    return <img src={mediaUrl(item.imageUrl)} alt={alt} className={className} loading={lazy ? 'lazy' : undefined} draggable={draggable} />;
  }
  return <GarmentTemplate type={item.type} hex={itemHex(item)} label={alt || undefined} className={className} />;
}
