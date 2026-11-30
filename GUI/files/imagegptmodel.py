import os
import openai
import openai

api_key = os.environ.get("OPENAI_API_KEY", "")  # set OPENAI_API_KEY in your environment; never commit keys
client = openai.OpenAI(api_key=api_key)



response = client.chat.completions.create(
    model="gpt-3.5-turbo-16k",
    messages = [
        {
            "role" : "user",
            "content" :
            [
                {"type" : "text", "text" : "What's in this image?"},
                {
                    "type" : "image_url",
                    "image_url": "https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Gfp-wisconsin-madison-the-nature-boardwalk.jpg/2560px-Gfp-wisconsin-madison-the-nature-boardwalk.jpg"
                }
            ]
        }
    ],
    max_tokens = 300
)

print(response.choices[0].message.content)