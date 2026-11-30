from flask import Flask, request, jsonify

app = Flask(__name__)

@app.route('/coordinates', methods=['POST'])
def coordinates():
    data = request.get_json()
    if not data:
        return "Invalid data", 400
    
    print(f"Received coordinates: {data}")
    return jsonify({"status": "success"}), 200

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)
