# Shadow Robot Configuration
# Edit these values to tune the shadow robot behavior

# Position scaling factor
# - PAROL6 uses large step counts (e.g., 50,000 steps)
# - Your NEMA 17 motors need smaller values
# - Start with 0.1 (10%) and adjust up/down
# - If shadow robot moves too little: increase (try 0.2, 0.5, 1.0)
# - If shadow robot moves too much: decrease (try 0.05, 0.01)
SCALE_FACTOR = 0.1

# Update rate limiting (seconds)
# - Prevents overwhelming Arduino during fast movements (like homing)
# - 0.1 = 10 updates per second (recommended for stability)
# - 0.05 = 20 updates per second (faster but may cause issues during homing)
# - 0.2 = 5 updates per second (very stable, slower response)
MIN_UPDATE_INTERVAL = 0.1

# Arduino COM port
ARDUINO_PORT = "COM7"

# Baud rate
BAUD_RATE = 115200
