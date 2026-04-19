package handler

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// Upgrader configuration
var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all origins for development
	},
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
}

// WSMessage represents a message sent over WebSocket
type WSMessage struct {
	Type    string          `json:"type"` // "snapshot", "log", "ping", "pong"
	Data    json.RawMessage `json:"data,omitempty"`
	Filters map[string]string `json:"filters,omitempty"`
}

// WSServer manages WebSocket connections
type WSServer struct {
	clients    map[*WSClient]bool
	broadcast  chan []byte
	register   chan *WSClient
	unregister chan *WSClient
	mu         sync.RWMutex
}

var wsServer *WSServer

// InitWSServer initializes the WebSocket server
func InitWSServer() {
	wsServer = &WSServer{
		clients:    make(map[*WSClient]bool),
		broadcast:  make(chan []byte, 256),
		register:   make(chan *WSClient),
		unregister: make(chan *WSClient),
	}
	go wsServer.run()
}

// BroadcastLog sends a log record to all connected clients
func BroadcastLog(data []byte) {
	if wsServer == nil {
		return
	}
	select {
	case wsServer.broadcast <- data:
	default:
		// Buffer full, skip
	}
}

func (s *WSServer) run() {
	for {
		select {
		case client := <-s.register:
			s.mu.Lock()
			s.clients[client] = true
			s.mu.Unlock()
			log.Printf("[WS] Client connected. Total: %d", len(s.clients))

		case client := <-s.unregister:
			s.mu.Lock()
			if _, ok := s.clients[client]; ok {
				delete(s.clients, client)
				close(client.send)
			}
			s.mu.Unlock()
			log.Printf("[WS] Client disconnected. Total: %d", len(s.clients))

		case message := <-s.broadcast:
			s.mu.RLock()
			for client := range s.clients {
				select {
				case client.send <- message:
				default:
					// Client buffer full, skip
				}
			}
			s.mu.RUnlock()
		}
	}
}

// HandleWS handles WebSocket upgrade and connection
func HandleWS(w http.ResponseWriter, r *http.Request) {
	if wsServer == nil {
		http.Error(w, "WebSocket server not initialized", http.StatusServiceUnavailable)
		return
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("[WS] Upgrade error: %v", err)
		return
	}

	client := &WSClient{
		conn:    conn,
		send:    make(chan []byte, 256),
		filters: make(map[string]string),
	}

	wsServer.register <- client

	// Send initial ping
	conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
	conn.WriteMessage(websocket.PingMessage, nil)
	conn.SetWriteDeadline(time.Time{})

	go client.writePump()
	go client.readPump()
}

// WSClient represents a connected WebSocket client
type WSClient struct {
	conn    *websocket.Conn
	send    chan []byte
	mu      sync.Mutex
	filters map[string]string
}

func (c *WSClient) readPump() {
	defer func() {
		wsServer.unregister <- c
		c.conn.Close()
	}()

	c.conn.SetReadLimit(4096)
	c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("[WS] Read error: %v", err)
			}
			break
		}

		// Parse client command
		var cmd map[string]interface{}
		if json.Unmarshal(message, &cmd) == nil {
			// Handle filter commands
			if filtersRaw, ok := cmd["filters"].(map[string]interface{}); ok {
				c.mu.Lock()
				for k, v := range filtersRaw {
					if vs, ok := v.(string); ok {
						c.filters[k] = vs
					}
				}
				c.mu.Unlock()
			}
			// Handle ping
			if cmd["type"] == "ping" {
				c.mu.Lock()
				response, _ := json.Marshal(map[string]interface{}{"type": "pong", "time": time.Now().Unix()})
				c.mu.Unlock()
				select {
				case c.send <- response:
				default:
				}
			}
		}
	}
}

func (c *WSClient) writePump() {
	ticker := time.NewTicker(30 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			// Wrap message with type if not already wrapped
			var msgData map[string]interface{}
			if json.Unmarshal(message, &msgData) == nil {
				if _, hasType := msgData["type"]; !hasType {
					wrapped := map[string]interface{}{
						"type": "log",
						"data": msgData,
					}
					message, _ = json.Marshal(wrapped)
				}
			}

			if err := c.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
