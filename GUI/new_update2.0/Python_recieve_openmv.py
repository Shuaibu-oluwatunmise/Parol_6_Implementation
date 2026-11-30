from flask import Flask, request, jsonify
import json

app = Flask(__name__)

@app.route('/coordinates', methods=['POST'])
def coordinates():
    data = request.get_json()
    coordinates_str = data.get('coordinates', '')

    try:
        coords = list(map(float, coordinates_str.split(',')))
        if len(coords) != 6:
            return jsonify({"error": "Expected 6 coordinates"}), 400
        x, y, z, rx, ry, rz = coords
    except ValueError:
        return jsonify({"error": "Invalid coordinates format"}), 400

    result = process_coordinates(x, y, z, rx, ry, rz)
    return jsonify(result)

def process_coordinates(x, y, z, rx, ry, rz):
    # Example calculations
    total_position = x + y + z
    total_rotation = rx + ry + rz
    average_position = total_position / 3
    average_rotation = total_rotation / 3
    
    return {
        "total_position": total_position,
        "total_rotation": total_rotation,
        "average_position": average_position,
        "average_rotation": average_rotation
    }

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)
