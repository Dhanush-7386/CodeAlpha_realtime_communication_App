import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VideoTile } from '../components/VideoTile.jsx';

describe('VideoTile', () => {
  it('shows an accessible fallback when camera video is unavailable', () => {
    render(
      <VideoTile
        participant={{ displayName: 'Avery Stone' }}
        stream={{ getVideoTracks: () => [] }}
        cameraEnabled={false}
        microphoneEnabled={false}
      />,
    );

    expect(screen.getByText('AS')).toBeInTheDocument();
    expect(screen.getByText('Avery Stone')).toBeInTheDocument();
  });

  it('labels the local presenting state', () => {
    render(
      <VideoTile
        participant={{ displayName: 'Dhanush' }}
        stream={{ getVideoTracks: () => [] }}
        isLocal
        screenSharing
      />,
    );

    expect(screen.getByText('(You)')).toBeInTheDocument();
    expect(screen.getByText('Presenting')).toBeInTheDocument();
  });
});

