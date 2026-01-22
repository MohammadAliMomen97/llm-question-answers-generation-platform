INSERT INTO app_role (code, label) VALUES
 ('admin','Administrator'),
 ('user','Standard User')
ON CONFLICT (code) DO NOTHING;

INSERT INTO prompt_kind (code, label) VALUES
 ('generation', 'generation'),
 ('check', 'check')
ON CONFLICT (code) DO NOTHING;

INSERT INTO prompt (title, body, kind_id, metadata, is_public, created_by) VALUES
 ('question_generation', 'Make a question similar to this question provided: ', (SELECT id FROM prompt_kind WHERE code = 'generation'), '{"temperature":0.7,"max_tokens":256,"top_p":1,"frequency_penalty":0,"presence_penalty":0}', TRUE, NULL),
 ('answer_check', 'Check the question provided with its answer and tell me if the question and answer are both correct or not.
 If they are correct write only one word: "correct". If they are not correct write "incorrect" and then explain why it is not correct.', (SELECT id FROM prompt_kind WHERE code = 'check'), '{"temperature":0.7,"max_tokens":256,"top_p":1,"frequency_penalty":0,"presence_penalty":0}', TRUE, NULL);

INSERT INTO app_user (first_name, last_name, username, email, password_hash, role_id, is_active, must_change_password)
SELECT 'Admin', 'Root', 'admin', NULL, '$argon2id$v=19$m=65536,t=3,p=4$hLB2Tolxzplzbs1Z653zPg$GXdbuklvZk9gDXL3CAIETbNVQU4YW+ZxJSxZWe8tdCo', id, TRUE, TRUE
FROM app_role WHERE code = 'admin'
ON CONFLICT DO NOTHING;