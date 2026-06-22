import io from 'k6/x/socket.io'; // Note: Requires xk6-socket.io extension to run in k6, or standard websockets
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 },  // Ramp-up to 50 users
    { duration: '1m', target: 500 },  // Stress load to 500 users
    { duration: '30s', target: 0 },   // Ramp-down
  ],
  thresholds: {
    connection_errors: ['rate<0.01'], // < 1% connection errors
  },
};

export default function () {
  const url = 'ws://127.0.0.1:5173/socket.io/?EIO=4&transport=websocket';
  
  // Connect socket.io client
  const client = io.connect(url, {
    transports: ['websocket'],
  });

  client.on('connect', () => {
    // 1. Simulate authentication and session setup
    client.emit('create-room', (res) => {
      check(res, {
        'room created successfully': (r) => r && r.ok === true,
      });

      if (res && res.roomId) {
        // 2. Simulate signaling load
        client.emit('join-room', { roomId: res.roomId }, (joinRes) => {
          check(joinRes, {
            'joined room successfully': (jr) => jr && jr.ok === true,
          });
        });

        // 3. Spam media state changes (stressing signaling)
        for (let i = 0; i < 5; i++) {
          client.emit('media-state', {
            camera: true,
            microphone: false,
            screenSharing: false,
          });
          sleep(0.5);
        }
      }
    });
  });

  client.on('connect_error', (err) => {
    check(err, {
      'connection error details': (e) => false,
    });
  });

  sleep(5);
  client.disconnect();
}
