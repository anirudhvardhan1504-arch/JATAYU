import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LayerSidebar, LayerSidebarProps } from '../components/map/LayerSidebar';

describe('Layer sidebar lifecycle', () => {
  it('can close and reopen after changing sections without changing hook order', () => {
    const props: LayerSidebarProps = {
      isOpen: false, onClose: vi.fn(), showRadar: false, onToggleRadar: vi.fn(),
      radarOpacity: 80, onChangeRadarOpacity: vi.fn(), showSatellite: false, onToggleSatellite: vi.fn(),
      showPrecipLayer: false, onTogglePrecipLayer: vi.fn(), showWindLayer: false, onToggleWindLayer: vi.fn(),
      isAuthorizedForSimulation: false, showSimulation: false, onToggleSimulation: vi.fn(),
      simulationLoading: false, simulationError: null, simulationData: null, onFocusAdyarReach: vi.fn(),
    };
    const { rerender } = render(<LayerSidebar {...props} />);
    expect(screen.queryByLabelText('Geospatial Layers Sidebar')).not.toBeInTheDocument();
    rerender(<LayerSidebar {...props} isOpen />);
    fireEvent.click(screen.getByText('A. LIVE MAPS'));
    rerender(<LayerSidebar {...props} />);
    rerender(<LayerSidebar {...props} isOpen />);
    expect(screen.getByLabelText('Geospatial Layers Sidebar')).toBeInTheDocument();
    expect(screen.getByText('RainViewer Radar')).toBeInTheDocument();
  });
});
