// Arquivo: server.js (Versão MongoDB Local)
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb'); 
const bcrypt = require('bcryptjs');
const bodyParser = require('body-parser');
const session = require('express-session');

const app = express();
const PORT = 3000;

// 🔗 URL DE CONEXÃO PARA O SERVIDOR LOCAL DO MONGODB
const uri = "mongodb://localhost:27017"; 
const client = new MongoClient(uri);

let db; // Variável global para o banco de dados

// Função para conectar ao MongoDB
async function connectToMongo() {
    try {
        await client.connect();
        // O banco de dados 'db_integrador' será criado automaticamente se não existir
        db = client.db('db_integrador'); 
        console.log("Conectado com sucesso ao MongoDB Local (db_integrador)! Servidor rodando em http://localhost:3000");
    } catch (e) {
        console.error("Erro ao conectar ao MongoDB Local:", e);
        console.error("Verifique se o serviço do MongoDB está ativo (porta 27017).");
        process.exit(1); // Encerra o servidor se a conexão falhar
    }
}


// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
    secret: 'chave_secreta_projeto_integrador',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 3600000 } // 1 hora
}));
app.use(express.static('public'));

// Middleware de Autenticação
function requireLogin(req, res, next) {
    if (req.session.userId) {
        next();
    } else {
        res.status(401).redirect('/login.html');
    }
}

// ------------------------------------------------------------------
// ROTAS DE AUTENTICAÇÃO
// ------------------------------------------------------------------

// Rota de Registro
app.post('/api/register', async (req, res) => {
    const { email, password, full_name } = req.body;
    if (!email || !password) return res.status(400).send('Dados inválidos.');

    try {
        const password_hash = await bcrypt.hash(password, 10);
        
        // Verifica se o usuário já existe
        const existingUser = await db.collection('users').findOne({ email: email });
        if (existingUser) {
            return res.status(409).json({ success: false, message: 'Email já em uso.' });
        }

        // Insere o novo usuário
        await db.collection('users').insertOne({ 
            email, 
            password_hash, 
            full_name,
            created_at: new Date()
        });
        
        res.status(201).json({ success: true, message: 'Usuário registrado com sucesso.' });
    } catch (error) {
        console.error("Erro no registro:", error);
        res.status(500).json({ success: false, message: 'Erro interno no servidor.' });
    }
});

// Rota de Login
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;

    try {
        const user = await db.collection('users').findOne({ email: email });

        if (!user) {
            return res.status(401).json({ success: false, message: 'Credenciais inválidas.' });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);

        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Credenciais inválidas.' });
        }

        // O _id do MongoDB é usado como userId na sessão
        req.session.userId = user._id.toString(); 
        res.json({ success: true, message: 'Login realizado com sucesso.' });

    } catch (error) {
        console.error("Erro no login:", error);
        res.status(500).json({ success: false, message: 'Erro interno no servidor.' });
    }
});

// ------------------------------------------------------------------
// ROTAS DE CRUD DE TASKS
// ------------------------------------------------------------------

// Rota para Visualizar (READ) Tasks
app.get('/api/tasks', requireLogin, async (req, res) => {
    try {
        const tasks = await db.collection('tasks').find({ 
            user_id: new ObjectId(req.session.userId) 
        }).toArray();
        
        // Renomeia _id para id e converte para string para o Front-end
        const formattedTasks = tasks.map(task => ({
            id: task._id.toString(),
            title: task.title,
            description: task.description,
            status: task.status
        }));
        
        res.json(formattedTasks);
    } catch (error) {
        console.error("Erro ao buscar tarefas:", error);
        res.status(500).json({ message: 'Erro ao buscar tarefas.' });
    }
});

// Rota para Criar (CREATE) uma Task
app.post('/api/tasks', requireLogin, async (req, res) => {
    const { title, description } = req.body;

    try {
        const newTask = {
            user_id: new ObjectId(req.session.userId), // Associa a tarefa ao usuário
            title,
            description,
            status: 'pending',
            created_at: new Date()
        };
        const result = await db.collection('tasks').insertOne(newTask);
        
        // Retorna a tarefa com o novo ID (String)
        res.status(201).json({ id: result.insertedId.toString(), title, description, status: 'pending' });
    } catch (error) {
        console.error("Erro ao criar tarefa:", error);
        res.status(500).json({ message: 'Erro ao criar tarefa.' });
    }
});

// Rota para Atualizar (UPDATE) uma Task
app.put('/api/tasks/:id', requireLogin, async (req, res) => {
    const { title, description, status } = req.body;
    const taskId = req.params.id;

    try {
        const result = await db.collection('tasks').updateOne(
            { 
                _id: new ObjectId(taskId), 
                user_id: new ObjectId(req.session.userId) // Garante que só edite a própria tarefa
            },
            { $set: { title, description, status } }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({ message: 'Tarefa não encontrada ou não pertence ao usuário.' });
        }
        res.json({ message: 'Tarefa atualizada.' });
    } catch (error) {
        console.error("Erro ao atualizar tarefa:", error);
        res.status(500).json({ message: 'Erro ao atualizar tarefa.' });
    }
});

// Rota para Apagar (DELETE) uma Task
app.delete('/api/tasks/:id', requireLogin, async (req, res) => {
    const taskId = req.params.id;
    
    try {
        const result = await db.collection('tasks').deleteOne({ 
            _id: new ObjectId(taskId),
            user_id: new ObjectId(req.session.userId) // Garante que só apague a própria tarefa
        });
        
        if (result.deletedCount === 0) {
            return res.status(404).json({ message: 'Tarefa não encontrada ou não pertence ao usuário.' });
        }
        res.json({ message: 'Tarefa apagada.' });
    } catch (error) {
        console.error("Erro ao apagar tarefa:", error);
        res.status(500).json({ message: 'Erro ao apagar tarefa.' });
    }
});

// Rota para o Dashboard (Protegida)
app.get('/dashboard', requireLogin, (req, res) => {
    res.sendFile(__dirname + '/public/dashboard.html');
});

// Inicializa a conexão e o servidor
connectToMongo().then(() => {
    app.listen(PORT, () => {
        // A mensagem de 'servidor rodando' será exibida APÓS a conexão bem-sucedida no connectToMongo()
    });
});