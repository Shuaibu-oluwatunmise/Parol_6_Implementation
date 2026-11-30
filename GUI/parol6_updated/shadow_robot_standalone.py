"""
Shadow Robot - Improved Version with Scaling and Rate Limiting

This version fixes:
1. Position scaling - so angles match PAROL6
2. Rate limiting - prevents crashes during homing
3. Better error handling

Usage:
1. Adjust SCALE_FACTOR in shadow_robot_config.py
2. Run: python shadow_robot_standalone.py
3. In another terminal: python Serial_sender_good_latest.py
"""

import serial
import time
from shadow_robot_config import SCALE_FACTOR, MIN_UPDATE_INTERVAL, ARDUINO_PORT, BAUD_RATE

# This will be replaced with actual Position_in from PAROL6
# For now, we'll create a test version
import multiprocessing

def shadow_robot_improved(Position_in):
    """
    Improved shadow robot with scaling and rate limiting.
    """
    try:
        print(f"[Shadow Robot] Connecting to {ARDUINO_PORT}...")
        arduino = serial.Serial(ARDUINO_PORT, BAUD_RATE, timeout=1)
        time.sleep(2)
        
        startup_msg = arduino.readline().decode().strip()
        print(f"[Shadow Robot] {startup_msg}")
        print(f"[Shadow Robot] Scale factor: {SCALE_FACTOR}")
        print(f"[Shadow Robot] Update interval: {MIN_UPDATE_INTERVAL}s")
        print("[Shadow Robot] Starting real-time mirroring...")
        
        last_positions = [0, 0, 0]
        last_send_time = time.time()
        
        while True:
            current_positions = [Position_in[0], Position_in[1], Position_in[2]]
            current_time = time.time()
            
            # Only send if positions changed AND enough time has passed
            if current_positions != last_positions and (current_time - last_send_time) >= MIN_UPDATE_INTERVAL:
                # Scale positions down for shadow robot
                scaled_positions = [int(pos * SCALE_FACTOR) for pos in current_positions]
                
                command = f"J0:{scaled_positions[0]},J1:{scaled_positions[1]},J2:{scaled_positions[2]}\n"
                arduino.write(command.encode())
                
                print(f"[Shadow] PAROL6: {current_positions} → Shadow: {scaled_positions}")
                
                last_positions = current_positions.copy()
                last_send_time = current_time
                
            time.sleep(0.02)  # Check frequently but send slowly
            
    except KeyboardInterrupt:
        print("\n[Shadow Robot] Stopping...")
    except Exception as e:
        print(f"[Shadow Robot] Error: {e}")
    finally:
        if 'arduino' in locals():
            arduino.close()
        print("[Shadow Robot] Disconnected.")


if __name__ == "__main__":
    # Test mode - simulate PAROL6 positions
    print("=" * 60)
    print("Shadow Robot - Standalone Test Mode")
    print("=" * 60)
    print("\nThis simulates PAROL6 movement for testing.")
    print("To use with real PAROL6, integrate into Serial_sender.py\n")
    
    Position_in = multiprocessing.Array("i", [0, 0, 0, 0, 0, 0], lock=False)
    
    # Start shadow robot in a thread
    import threading
    shadow_thread = threading.Thread(target=shadow_robot_improved, args=(Position_in,), daemon=True)
    shadow_thread.start()
    
    # Simulate PAROL6 movement
    try:
        print("\nSimulating PAROL6 movement...")
        print("Press Ctrl+C to stop\n")
        
        step = 0
        while True:
            # Simulate realistic PAROL6 step counts
            Position_in[0] = step * 1000  # Base: 0 to 100,000 steps
            Position_in[1] = step * 500   # Shoulder: 0 to 50,000 steps
            Position_in[2] = step * 300   # Elbow: 0 to 30,000 steps
            
            step += 1
            if step > 100:
                step = -100  # Go back and forth
            
            time.sleep(0.5)
            
    except KeyboardInterrupt:
        print("\n\nTest stopped.")
