import serial
import time

# Open serial connection to Arduino
ard_ser = serial.Serial('COM2', 9600)  # Adjust 'COM3' to match your Arduino's port

# Wait for Arduino to initialize
time.sleep(2)

# Function to send commands to Arduino
def send_command(command):
    ard_ser.write(command.encode())

