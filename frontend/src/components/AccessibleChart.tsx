import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { ChartTable } from '@/lib/chartSummary';

/**
 * Wraps a chart so it is not silent to a screen reader: the caption says what
 * the chart shows, and the table carries the numbers behind it. Both are only
 * read out, never drawn, so the visual panel is unchanged.
 */
export function AccessibleChart({
  summary,
  table,
  className,
  children,
}: {
  summary: string;
  table?: ChartTable;
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure className={cn('m-0', className)}>
      <figcaption className="sr-only">{summary}</figcaption>
      {children}
      {table && table.rows.length > 0 && (
        // Wrapped rather than putting sr-only on the table itself: a table box
        // grows back to fit its content, so the 1px clip only holds on the div.
        <div className="sr-only">
        <table>
          <caption>{table.caption}</caption>
          <thead>
            <tr>
              {table.head.map((cell) => (
                <th key={cell} scope="col">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={String(row[0])}>
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={i}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </figure>
  );
}
