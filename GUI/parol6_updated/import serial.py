import serial
import logging

# Setup logging
logging.basicConfig(level=logging.DEBUG,
                    format='%(asctime)s.%(msecs)03d %(levelname)s:\t%(message)s',
                    datefmt='%H:%M:%S')

# Serial port initialization
def setup_serial(port, baudrate=9600):
    try:
        ser = serial.Serial(port, baudrate, timeout=1)
        logging.info(f"Serial port {port} opened successfully.")
        return ser
    except serial.SerialException as e:
        logging.error(f"Could not open serial port {port}: {e}")
        return None

# Main function
def main():
    # Set the specific COM ports for your Arduino and other device
    arduino_port = setup_serial('COM5', 9600)  # Higher baudrate for Arduino
    other_device_port = setup_serial('COM3', 9600)

    # Example of sending a command to the Arduino
    if arduino_port:
        try:
            arduino_port.write(b'Hello Arduino\n')
            response = arduino_port.readline()
            logging.info(f"Received from Arduino: {response.decode().strip()}")
        except Exception as e:
            logging.error(f"Error communicating with Arduino: {e}")

    # Example of sending a command to another device on COM3
    if other_device_port:
        try:
            other_device_port.write(b'Command to device\n')
            response = other_device_port.readline()
            logging.info(f"Received from device on COM3: {response.decode().strip()}")
        except Exception as e:
            logging.error(f"Error communicating with device on COM3: {e}")

if __name__ == "__main__":
    main()
