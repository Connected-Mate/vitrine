import { useEffect, useState } from 'react';
import { FORMAT_BY_ID, FORMATS, NETWORK_LABEL, NETWORKS, sizeLabel, type Network } from '../../core/formats';
import { Tile } from '../controls';
import { NetworkLogo } from './NetworkLogo';
import { RatioSwatch, shortName, tileName } from './formatLabels';

type Filter = Network | 'all';

/**
 * Format section: a row of small network chips (logo only, "Tous" first) that filters
 * the 3-column ratio tiles below. The filter follows the active format's network.
 */
export function FormatPicker({ active, onActivate }: { active: string; onActivate: (id: string) => void }) {
  const activeNet = FORMAT_BY_ID[active]?.network ?? 'x';
  const [filter, setFilter] = useState<Filter>(activeNet);

  // a format chosen elsewhere (proposed formats, restored settings) brings its network in view
  useEffect(() => {
    setFilter((cur) => (cur === 'all' || cur === activeNet ? cur : activeNet));
  }, [activeNet]);

  const shown = filter === 'all' ? FORMATS : FORMATS.filter((f) => f.network === filter);
  const nets = NETWORKS.filter((n) => FORMATS.some((f) => f.network === n));

  return (
    <>
      <div className="net-chips" role="group" aria-label="Réseau">
        <button type="button" className="net-chip" aria-pressed={filter === 'all'} data-network-filter="all" title="Tous les formats" onClick={() => setFilter('all')}>
          Tous
        </button>
        {nets.map((n) => (
          <button
            key={n}
            type="button"
            className="net-chip is-logo"
            aria-pressed={filter === n}
            aria-label={NETWORK_LABEL[n]}
            title={NETWORK_LABEL[n]}
            data-network-filter={n}
            onClick={() => setFilter(n)}
          >
            <NetworkLogo network={n} size={13} />
          </button>
        ))}
      </div>
      <div className="tiles" role="group" aria-label={filter === 'all' ? 'Format' : `Format ${NETWORK_LABEL[filter]}`}>
        {shown.map((f) => (
          <Tile
            key={f.id}
            name={tileName(f)}
            pressed={f.id === active}
            title={`${NETWORK_LABEL[f.network]} · ${f.name} · ${sizeLabel(f)}`}
            data={{ 'data-format': f.id, 'aria-label': `${shortName(f)}, ${sizeLabel(f)} pixels` }}
            onClick={() => onActivate(f.id)}
            swatch={
              <>
                <NetworkLogo network={f.network} size={10} className="tile-logo" />
                <RatioSwatch f={f} fill="rgba(13,13,13,.72)" />
              </>
            }
          />
        ))}
      </div>
    </>
  );
}
