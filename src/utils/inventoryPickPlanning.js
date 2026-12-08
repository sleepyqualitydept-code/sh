/**
 * Builds a read-only warehouse pick view from the immutable inventory ledger.
 * Bucket balances are gross physical balances; reservation allocation is warehouse-level,
 * so this helper deliberately does not claim a bucket-level available balance.
 */
export function buildReservationPickOptions({ reservation, transactions = [], locations = [], lots = [] }) {
  if (!reservation?.material_id || !reservation?.warehouse_id) return [];
  const locationById = new Map(locations.map((row) => [row.id, row]));
  const lotById = new Map(lots.map((row) => [row.id, row]));
  const buckets = new Map();
  for (const row of transactions) {
    if (row.material_id !== reservation.material_id || row.warehouse_id !== reservation.warehouse_id) continue;
    const key = `${row.location_id || ''}::${row.lot_id || ''}`;
    const current = buckets.get(key) || { location_id: row.location_id || null, lot_id: row.lot_id || null, quantity: 0 };
    current.quantity += Number(row.quantity_delta || 0);
    buckets.set(key, current);
  }
  return [...buckets.values()]
    .filter((bucket) => bucket.quantity > 0)
    .filter((bucket) => {
      if (!bucket.location_id) return !transactions.some((row) => row.material_id === reservation.material_id && row.warehouse_id === reservation.warehouse_id && row.location_id);
      return locationById.has(bucket.location_id) && locationById.get(bucket.location_id).is_active !== false;
    })
    .filter((bucket) => {
      if (!bucket.lot_id) return !transactions.some((row) => row.material_id === reservation.material_id && row.warehouse_id === reservation.warehouse_id && row.lot_id);
      const lot = lotById.get(bucket.lot_id);
      return !!lot && lot.quality_status === 'accepted';
    })
    .map((bucket) => ({
      ...bucket,
      location: bucket.location_id ? locationById.get(bucket.location_id) : null,
      lot: bucket.lot_id ? lotById.get(bucket.lot_id) : null,
    }))
    .sort((a, b) => (b.quantity - a.quantity) || String(a.location?.location_code || '').localeCompare(String(b.location?.location_code || '')) || String(a.lot?.lot_number || '').localeCompare(String(b.lot?.lot_number || '')));
}

export function getReservationOutstanding(reservation) {
  return Math.max(0, Number(reservation?.quantity_reserved || 0) - Number(reservation?.quantity_issued || 0) - Number(reservation?.quantity_released || 0));
}
