import { mergeIdenticalLines, parseBundleLabel } from '../lib/invoice-rules'
import { splitItemName } from '../lib/partner-item-label'
import { formatRupiah } from '../lib/partner-product-rules'
import { useOptionalPartnerI18n } from './PartnerI18n'
import type { InvoiceDetail } from '../lib/invoice-functions'

/** Baris total tagihan. `amount` sudah dikurangi diskon. */
export type InvoiceLinesTotal = {
  pcs: number
  amount: number
  discount?: InvoiceDetail['discount']
}

type Line = {
  id: string
  submitNo: number
  kind: 'satuan' | 'paket'
  label: string
  qty: number
  unitPrice: number
  amount: number
}

/** Sel Jumlah: digabung (rowSpan) untuk semua isi satu paket. */
export type AmountCell = {
  amount: number
  rowSpan: number
  bundleName?: string
  hint?: string
}

export type InvoiceRow = {
  key: string
  name: string
  qty: number
  /** Ada di baris pertama tiap submit: jumlah baris submit itu. */
  submitSpan?: number
  submitNo: number
  /** Ada di baris pertama tiap paket, dan di tiap barang satuan. */
  amount?: AmountCell
}

/**
 * Baris tabel bergaya spreadsheet, dipakai di layar dan lembar cetak. Per
 * submit: paket dulu (dibongkar jadi isinya), lalu satuan.
 */
export function buildInvoiceRows(lines: Array<Line>): Array<InvoiceRow> {
  const submitNos = [...new Set(lines.map((l) => l.submitNo))].sort(
    (a, b) => a - b,
  )
  const merged = mergeIdenticalLines(lines)
  return submitNos.flatMap((no) => {
    const own = merged.filter((l) => l.submitNo === no)
    const ordered = [
      ...own.filter((l) => l.kind === 'paket'),
      ...own.filter((l) => l.kind !== 'paket'),
    ]
    const rows: Array<InvoiceRow> = ordered.flatMap((l): Array<InvoiceRow> => {
      const parsed = l.kind === 'paket' ? parseBundleLabel(l.label) : null
      if (!parsed) {
        return [
          {
            key: l.id,
            name: l.label,
            qty: l.qty,
            submitNo: no,
            amount: {
              amount: l.amount,
              rowSpan: 1,
              bundleName: l.kind === 'paket' ? l.label : undefined,
              hint:
                l.kind !== 'paket' && l.qty > 1
                  ? `@ ${formatRupiah(l.unitPrice)}`
                  : undefined,
            },
          },
        ]
      }
      return parsed.items.map((item, i) => ({
        key: `${l.id}-${i}`,
        name: item.name,
        qty: item.qty * l.qty,
        submitNo: no,
        amount:
          i === 0
            ? {
                amount: l.amount,
                rowSpan: parsed.items.length,
                bundleName:
                  l.qty > 1
                    ? `${parsed.ruleName} · ${l.qty}×`
                    : parsed.ruleName,
              }
            : undefined,
      }))
    })
    if (rows.length > 0) rows[0].submitSpan = rows.length
    return rows
  })
}

/**
 * Rincian tagihan bergaya spreadsheet: kolom Submit ke digabung per submit,
 * kolom Jumlah digabung per paket (nama paket di bawah harganya). Di layar
 * sempit (HP) tampil sebagai kartu per submit (lihat InvoiceLinesCards).
 */
export default function InvoiceLinesBySubmit({
  lines,
  total,
}: {
  lines: Array<Line>
  /** Kalau diisi, tampil sebagai baris terakhir tabel. */
  total?: InvoiceLinesTotal
}) {
  const iv = useOptionalPartnerI18n().t.invoice
  const rows = buildInvoiceRows(lines)
  const border = { borderColor: 'var(--app-border)' }
  const soft = { color: 'var(--app-text-soft)' }
  const cell = 'border-t border-l px-3 py-2 align-middle'
  const th =
    'border-l px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide'
  return (
    <>
      <InvoiceLinesCards rows={rows} total={total} />
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[620px] border-collapse text-[13px]">
          <thead
            style={{ color: 'var(--pm-gold-text)', background: 'var(--pm-tint)' }}
          >
            <tr>
              <th
                className={`${th} w-[84px] border-l-0 text-center`}
                style={border}
              >
                {iv.linesSubmit}
              </th>
              <th className={th} style={border}>
                {iv.linesItem}
              </th>
              <th className={`${th} w-[130px]`} style={border}>
                {iv.linesVariation}
              </th>
              <th className={`${th} w-[72px]`} style={border}>
                {iv.linesSize}
              </th>
              <th className={`${th} w-[56px] text-right`} style={border}>
                {iv.linesQty}
              </th>
              <th className={`${th} w-[150px] text-right`} style={border}>
                {iv.linesAmount}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const { product, size, variation } = splitItemName(r.name)
              return (
                <tr key={r.key}>
                  {r.submitSpan !== undefined && (
                    <td
                      rowSpan={r.submitSpan}
                      className={`${cell} pm-num border-l-0 text-center font-semibold`}
                      style={border}
                    >
                      #{r.submitNo}
                    </td>
                  )}
                  <td className={cell} style={border}>
                    {product}
                  </td>
                  <td className={cell} style={border}>
                    {variation ?? '–'}
                  </td>
                  <td className={cell} style={border}>
                    {size ?? '–'}
                  </td>
                  <td
                    className={`${cell} pm-num text-right font-semibold`}
                    style={border}
                  >
                    {r.qty}
                  </td>
                  {r.amount && (
                    <td
                      rowSpan={r.amount.rowSpan}
                      className={`${cell} text-right`}
                      style={border}
                    >
                      <p className="pm-num whitespace-nowrap font-semibold">
                        {formatRupiah(r.amount.amount)}
                      </p>
                      {r.amount.bundleName && (
                        <p className="mt-0.5 text-[10px] leading-tight">
                          <span
                            className="mr-1 rounded-full px-1 text-[8px] font-bold uppercase"
                            style={{
                              background: 'var(--app-accent-soft)',
                              color: 'var(--app-accent)',
                            }}
                          >
                            {iv.bundleTag}
                          </span>
                          <span style={soft}>{r.amount.bundleName}</span>
                        </p>
                      )}
                      {r.amount.hint && (
                        <p className="pm-num text-[11px]" style={soft}>
                          {r.amount.hint}
                        </p>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
          {total && (
            <tfoot className="font-bold">
              {total.discount && (
                <>
                  <tr className="font-semibold">
                    <td colSpan={5} className={`${cell} border-l-0`} style={border}>
                      {iv.subtotal}
                    </td>
                    <td className={`${cell} pm-num whitespace-nowrap text-right`} style={border}>
                      {formatRupiah(total.discount.subtotal)}
                    </td>
                  </tr>
                  <tr className="font-semibold" style={{ color: 'var(--app-success)' }}>
                    <td colSpan={5} className={`${cell} border-l-0`} style={border}>
                      {iv.discountLabel(total.discount.tier)}
                    </td>
                    <td className={`${cell} pm-num whitespace-nowrap text-right`} style={border}>
                      −{formatRupiah(total.discount.amount)}
                    </td>
                  </tr>
                </>
              )}
              <tr>
                <td colSpan={4} className={`${cell} border-l-0`} style={border}>
                  {iv.linesTotal}
                </td>
                <td className={`${cell} pm-num text-right`} style={border}>
                  {total.pcs}
                </td>
                <td
                  className={`${cell} pm-num whitespace-nowrap text-right text-base`}
                  style={border}
                >
                  {formatRupiah(total.amount)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  )
}

/** Tag kecil "PAKET". */
function BundleTag() {
  const iv = useOptionalPartnerI18n().t.invoice
  return (
    <span
      className="mr-1.5 rounded-full px-1.5 py-px text-[9px] font-bold uppercase"
      style={{
        background: 'var(--app-accent-soft)',
        color: 'var(--app-accent)',
      }}
    >
      {iv.bundleTag}
    </span>
  )
}

/** Nama barang + variasi · ukuran di bawahnya. */
function ItemText({ name, hint }: { name: string; hint?: string }) {
  const iv = useOptionalPartnerI18n().t.invoice
  const { product, size, variation } = splitItemName(name)
  const detail = [variation, size && iv.sizeOf(size)]
    .filter(Boolean)
    .join(' · ')
  const soft = { color: 'var(--app-text-soft)' }
  return (
    <div className="min-w-0">
      <p>{product}</p>
      {detail && (
        <p className="text-[12px]" style={soft}>
          {detail}
        </p>
      )}
      {hint && (
        <p className="pm-num text-[12px]" style={soft}>
          {hint}
        </p>
      )}
    </div>
  )
}

/**
 * Tampilan HP: satu bagian per submit, tiap paket jadi satu kartu (nama paket
 * + harga, isinya di bawah) dan tiap barang satuan satu baris. Memakai baris
 * yang sama dengan tabel, jadi penggabungan dan urutannya identik.
 */
function InvoiceLinesCards({
  rows,
  total,
}: {
  rows: Array<InvoiceRow>
  total?: InvoiceLinesTotal
}) {
  const iv = useOptionalPartnerI18n().t.invoice
  const border = { borderColor: 'var(--app-border)' }
  const soft = { color: 'var(--app-text-soft)' }

  // Kelompokkan: submit → blok (baris pertama membawa sel Jumlah, rowSpan = isi blok).
  const submits: Array<{
    no: number
    blocks: Array<{ amount: AmountCell; rows: Array<InvoiceRow> }>
  }> = []
  for (let i = 0; i < rows.length;) {
    const head = rows[i]
    if (head.submitSpan !== undefined)
      submits.push({ no: head.submitNo, blocks: [] })
    const span = head.amount?.rowSpan ?? 1
    if (head.amount) {
      submits[submits.length - 1].blocks.push({
        amount: head.amount,
        rows: rows.slice(i, i + span),
      })
    }
    i += span
  }

  return (
    <div className="flex flex-col text-[13px] sm:hidden">
      {submits.map((sub) => (
        <section
          key={sub.no}
          className="border-t first:border-t-0"
          style={border}
        >
          <h3
            className="px-4 py-2 text-[11px] font-bold uppercase tracking-wide"
            style={{ color: 'var(--pm-gold-text)', background: 'var(--pm-tint)' }}
          >
            {iv.submitHeading(sub.no)}
          </h3>
          <ul>
            {sub.blocks.map((b) => (
              <li
                key={b.rows[0].key}
                className="border-t px-4 py-3 first:border-t-0"
                style={border}
              >
                {b.amount.bundleName ? (
                  <>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 text-[12px] font-semibold">
                        <BundleTag />
                        {b.amount.bundleName}
                      </p>
                      <span className="pm-num whitespace-nowrap font-semibold">
                        {formatRupiah(b.amount.amount)}
                      </span>
                    </div>
                    <ul
                      className="mt-2 flex flex-col gap-2 border-l-2 pl-3"
                      style={border}
                    >
                      {b.rows.map((r) => (
                        <li
                          key={r.key}
                          className="flex items-baseline justify-between gap-3"
                        >
                          <ItemText name={r.name} />
                          <span className="pm-num font-semibold">×{r.qty}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="flex items-baseline justify-between gap-3">
                    <ItemText name={b.rows[0].name} hint={b.amount.hint} />
                    <div className="shrink-0 text-right">
                      <p className="pm-num whitespace-nowrap font-semibold">
                        {formatRupiah(b.amount.amount)}
                      </p>
                      <p className="pm-num text-[12px]" style={soft}>
                        ×{b.rows[0].qty}
                      </p>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {total?.discount && (
        <div className="flex flex-col gap-1 border-t px-4 py-3 text-[13px]" style={border}>
          <div className="flex items-baseline justify-between gap-3">
            <span>{iv.subtotal}</span>
            <span className="pm-num whitespace-nowrap">
              {formatRupiah(total.discount.subtotal)}
            </span>
          </div>
          <div
            className="flex items-baseline justify-between gap-3"
            style={{ color: 'var(--app-success)' }}
          >
            <span>{iv.discountLabel(total.discount.tier)}</span>
            <span className="pm-num whitespace-nowrap">
              −{formatRupiah(total.discount.amount)}
            </span>
          </div>
        </div>
      )}
      {total && (
        <div
          className="flex items-baseline justify-between gap-3 border-t px-4 py-3 font-bold"
          style={border}
        >
          <span>
            {iv.linesTotal} · <span className="pm-num">{total.pcs} pcs</span>
          </span>
          <span className="pm-num whitespace-nowrap text-base">
            {formatRupiah(total.amount)}
          </span>
        </div>
      )}
    </div>
  )
}
