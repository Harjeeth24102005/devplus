import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

export function useSocket(handlers = {}) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const token = localStorage.getItem('devpulse_token');
    if (!token) {
      setConnected(false);
      return undefined;
    }

    const url = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? 'http://localhost:5000' : window.location.origin);
    const socket = io(url, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    const eventNames = [
      'monitoring:check',
      'monitoring:incident',
      'monitoring:recovered',
      'event:created',
      'incident:created',
      'incident:updated',
      'notification:created',
    ];

    eventNames.forEach((eventName) => {
      socket.on(eventName, (payload) => {
        if (typeof handlersRef.current[eventName] === 'function') {
          handlersRef.current[eventName](payload);
        }
      });
    });

    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, []);

  return { connected };
}
