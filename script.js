let isLoggedIn = false;
let currentUser = null;
let cart = JSON.parse(localStorage.getItem('cart')) || [];
let wishlist = JSON.parse(localStorage.getItem('wishlist')) || [];

const productsData = {
    featured: [
        { name: 'Cafe Irish', price: 4.60, oldPrice: 5.30, discount: '-13%', image: 'img/cafe-irish.jpg', stars: 4, description: 'Café irlandés Premium con un toque de whisky y crema' },
        { name: 'Cafe Inglés', price: 5.70, oldPrice: 7.30, discount: '-22%', image: 'img/cafe-ingles.jpg', stars: 3, description: 'Clásico café inglés con leche evaporada' },
        { name: 'Cafe Australiano', price: 3.20, oldPrice: null, discount: null, image: 'img/cafe-australiano.jpg', stars: 5, description: 'Café aussie con espuma de leche suave' },
        { name: 'Cafe Helado', price: 5.60, oldPrice: null, discount: null, image: 'img/cafe-helado.jpg', stars: 4, description: 'Refrescante café frío con hielo y leche condensada' }
    ],
    recent: [
        { name: 'Cafe Vienés', price: 3.85, oldPrice: 5.50, discount: '-30%', image: 'img/cafe-viena.jpg', stars: 5, description: 'Café vienés con crema batida y chocolate' },
        { name: 'Cafe Liqueurs', price: 5.60, oldPrice: null, discount: null, image: 'img/cafe-liqueurs.jpg', stars: 4, description: 'Café con licores selectos y nata' },
        { name: 'Cafe Irlandés', price: 4.90, oldPrice: 6.00, discount: '-18%', image: 'img/cafe-irish.jpg', stars: 4, description: 'Café irlandés Premium con un toque de whisky' },
        { name: 'Cafe Australiano', price: 3.20, oldPrice: null, discount: null, image: 'img/cafe-australiano.jpg', stars: 5, description: 'Café aussie con espuma de leche suave' }
    ],
    bestSellers: [
        { name: 'Cafe Helado', price: 5.60, oldPrice: null, discount: null, image: 'img/cafe-helado.jpg', stars: 4, description: 'Refrescante café frío con hielo y leche condensada' },
        { name: 'Cafe Inglés', price: 5.70, oldPrice: 7.30, discount: '-22%', image: 'img/cafe-ingles.jpg', stars: 3, description: 'Clásico café inglés con leche evaporada' },
        { name: 'Cafe Irish', price: 4.60, oldPrice: 5.30, discount: '-13%', image: 'img/cafe-irish.jpg', stars: 4, description: 'Café irlandés Premium con un toque de whisky y crema' },
        { name: 'Cafe Vienna', price: 4.20, oldPrice: null, discount: null, image: 'img/cafe-viena.jpg', stars: 5, description: 'Café vienés con crema batida y chocolate' }
    ]
};

const categoriesData = {
    'Café moca': { filter: 'moca' },
    'Expreso Americano': { filter: 'expreso' },
    'Capuchino': { filter: 'capuchino' }
};

function init() {
    renderPage();
    updateCartUI();
    setupMenuMobile();
    setupSearch();
    setupCategoryLinks();
    setupBlogLinks();
    setupSocialIcons();
    setupFilters();
    setupProductActions();
    setupNewsletter();
    setupAuthModal();
    setupUserIcons();
}

function renderPage() {
    const header = document.getElementById('header');
    const main = document.getElementById('main-content');
    const footer = document.getElementById('footer');

    header.innerHTML = `
        <div class="container-hero">
            <div class="container">
                <div class="hero">
                    <div class="customer-support">
                        <i class="fa-solid fa-headset"></i>
                        <div class="content-customer-support">
                            <span>Soporte</span>
                            <span>+57 300 123 4567</span>
                        </div>
                    </div>
                    <div class="container-logo">
                        <i class="fa-solid fa-mug-hot"></i>
                        <h1><a href="#">Baristas</a></h1>
                    </div>
                    <div class="container-user">
                        <i class="fa-regular fa-user"></i>
                        <div class="content-shopping-cart">
                            <i class="fa-solid fa-basket-shopping"></i>
                            <span class="number">(0)</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div class="container-navbar">
            <div class="container">
                <nav class="navbar">
                    <i class="fa-solid fa-bars"></i>
                    <ul class="menu">
                        <li><a href="#" onclick="navigateTo('home')">Inicio</a></li>
                        <li><a href="#" onclick="navigateTo('products')">Productos</a></li>
                        <li><a href="#" onclick="navigateTo('about')">Nosotros</a></li>
                        <li><a href="#" onclick="navigateTo('blog')">Blog</a></li>
                        <li><a href="#" onclick="navigateTo('contact')">Contacto</a></li>
                    </ul>
                    <form class="search-form">
                        <input type="search" placeholder="Buscar productos..." />
                        <button class="btn-search"><i class="fa-solid fa-magnifying-glass"></i></button>
                    </form>
                </nav>
            </div>
        </div>
    `;

    main.innerHTML = `
        <section class="banner">
            <div class="content-banner">
                <p>Bienvenido a Baristas</p>
                <h2>El mejor café <br />para los mejores momentos</h2>
                <a href="#">Ver productos</a>
            </div>
        </section>

        <section class="container-features">
            <div class="card-feature">
                <i class="fa-solid fa-plane"></i>
                <div class="feature-content">
                    <span>Envío gratis</span>
                    <p>En pedidos mayores a $20</p>
                </div>
            </div>
            <div class="card-feature">
                <i class="fa-solid fa-wallet"></i>
                <div class="feature-content">
                    <span>Contra entrega</span>
                    <p>Paga cuando recibas</p>
                </div>
            </div>
            <div class="card-feature">
                <i class="fa-solid fa-gift"></i>
                <div class="feature-content">
                    <span>Tarjeta de regalo</span>
                    <p>Bono especial de regalo</p>
                </div>
            </div>
            <div class="card-feature">
                <i class="fa-solid fa-headset"></i>
                <div class="feature-content">
                    <span>Servicio 24/7</span>
                    <p>Todo el tiempo de soporte</p>
                </div>
            </div>
        </section>

        <section class="top-categories">
            <h2 class="heading-1">Categorías</h2>
            <div class="container-categories">
                <div class="card-category category-moca">
                    <p>Café moca</p>
                    <span>Ver más</span>
                </div>
                <div class="card-category category-capuchino">
                    <p>Capuchino</p>
                    <span>Ver más</span>
                </div>
                <div class="card-category category-expreso">
                    <p>Expreso Americano</p>
                    <span>Ver más</span>
                </div>
            </div>
        </section>

        <section class="top-products">
            <h2 class="heading-1">Productos Destacados</h2>
            <div class="container-options">
                <span class="active">Destacados</span>
                <span>Más recientes</span>
                <span>Mejores Vendidos</span>
            </div>
            <div class="container-products"></div>
        </section>

        <section class="gallery">
            <div class="gallery-img-3">
                <img src="img/gallery1.jpg" alt="Gallery 1">
            </div>
            <img src="img/gallery2.jpg" alt="Gallery 2">
            <img src="img/gallery3.jpg" alt="Gallery 3">
            <img src="img/gallery4.jpg" alt="Gallery 4">
            <img src="img/gallery5.jpg" alt="Gallery 5">
        </section>

        <section class="blogs">
            <h2 class="heading-1">Últimos Blogs</h2>
            <div class="container-blogs">
                <div class="card-blog">
                    <div class="container-img">
                        <img src="img/blog-1.jpg" alt="Blog 1">
                        <div class="button-group-blog">
                            <span><i class="fa-solid fa-magnifying-glass"></i></span>
                            <span><i class="fa-solid fa-link"></i></span>
                        </div>
                    </div>
                    <div class="content-blog">
                        <h3>El arte del café perfecto</h3>
                        <p>Descubre los secretos para preparar el mejor café en casa con nuestros consejos expertos.</p>
                        <span>Leer más</span>
                    </div>
                </div>
                <div class="card-blog">
                    <div class="container-img">
                        <img src="img/blog-2.jpg" alt="Blog 2">
                        <div class="button-group-blog">
                            <span><i class="fa-solid fa-magnifying-glass"></i></span>
                            <span><i class="fa-solid fa-link"></i></span>
                        </div>
                    </div>
                    <div class="content-blog">
                        <h3>Variedades de café premium</h3>
                        <p>Conoce las diferentes variedades de café de todo el mundo y sus características únicas.</p>
                        <span>Leer más</span>
                    </div>
                </div>
                <div class="card-blog">
                    <div class="container-img">
                        <img src="img/blog-3.jpg" alt="Blog 3">
                        <div class="button-group-blog">
                            <span><i class="fa-solid fa-magnifying-glass"></i></span>
                            <span><i class="fa-solid fa-link"></i></span>
                        </div>
                    </div>
                    <div class="content-blog">
                        <h3>Beneficios del café para la salud</h3>
                        <p>Conoce todos los beneficios que el café aporta a tu salud cuando se consume con moderación.</p>
                        <span>Leer más</span>
                    </div>
                </div>
            </div>
        </section>
    `;

    footer.innerHTML = `
        <footer class="footer">
            <div class="container">
                <div class="container-footer">
                    <div class="menu-footer">
                        <div class="contact-info">
                            <h4 class="title-footer">Contacto</h4>
                            <div class="content">
                                <p>Baristas Coffee Shop</p>
                                <p>Av. Libertador 1234, Caracas</p>
                                <p>+58 300 123 4567</p>
                                <p>info@baristas.com</p>
                            </div>
                        </div>
                        <div class="information">
                            <h4 class="title-footer">Información</h4>
                            <ul>
                                <li><a href="#">Acerca de nosotros</a></li>
                                <li><a href="#">Envíos y devoluciones</a></li>
                                <li><a href="#">Términos y condiciones</a></li>
                                <li><a href="#">Política de privacidad</a></li>
                            </ul>
                        </div>
                        <div class="my-account">
                            <h4 class="title-footer">Mi cuenta</h4>
                            <ul>
                                <li><a href="#" onclick="openAuthModal()">Mi cuenta</a></li>
                                <li><a href="#">Historial de pedidos</a></li>
                                <li><a href="#">Lista de deseos</a></li>
                                <li><a href="#">Boletín</a></li>
                            </ul>
                        </div>
                        <div class="newsletter">
                            <h4 class="title-footer">Boletín</h4>
                            <div class="content">
                                <p>Suscríbete para recibir novedades y ofertas especiales</p>
                                <input type="email" placeholder="Tu correo electrónico">
                                <button>Suscribirse</button>
                            </div>
                        </div>
                    </div>
                    <div class="social-icons">
                        <span class="facebook"><i class="fa-brands fa-facebook-f"></i></span>
                        <span class="twitter"><i class="fa-brands fa-twitter"></i></span>
                        <span class="youtube"><i class="fa-brands fa-youtube"></i></span>
                        <span class="pinterest"><i class="fa-brands fa-pinterest-p"></i></span>
                        <span class="instagram"><i class="fa-brands fa-instagram"></i></span>
                    </div>
                </div>
                <div class="copyright">
                    <p>© 2026 Baristas. Todos los derechos reservados.</p>
                </div>
            </div>
        </footer>
    `;
}

function navigateTo(page) {
    const main = document.getElementById('main-content');

    switch(page) {
        case 'home':
            location.reload();
            break;
        case 'products':
            main.innerHTML = `
                <section class="main-content" style="padding: 4rem 0;">
                    <div class="container">
                        <h2 class="heading-1" style="margin-bottom: 3rem;">Nuestros Productos</h2>
                        <div class="container-products" style="grid-template-columns: repeat(auto-fit, minmax(25rem, 1fr));">
                            ${[...productsData.featured, ...productsData.recent, ...productsData.bestSellers].map(product => `
                                <div class="card-product" data-name="${product.name}">
                                    <div class="container-img">
                                        <img src="${product.image}" alt="${product.name}" />
                                        ${product.discount ? `<span class="discount">${product.discount}</span>` : ''}
                                        <div class="button-group">
                                            <span class="view-btn"><i class="fa-regular fa-eye"></i></span>
                                            <span class="wishlist-btn"><i class="fa-regular fa-heart"></i></span>
                                        </div>
                                    </div>
                                    <div class="content-card-product">
                                        <div class="stars">${generateStars(product.stars)}</div>
                                        <h3>${product.name}</h3>
                                        <span class="add-cart"><i class="fa-solid fa-basket-shopping"></i></span>
                                        <p class="price">$${product.price.toFixed(2)}</p>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </section>
            `;
            setupProductActions();
            break;
        case 'about':
            main.innerHTML = `
                <section class="main-content" style="padding: 4rem 0;">
                    <div class="container">
                        <h2 class="heading-1" style="margin-bottom: 3rem;">Sobre Nosotros</h2>
                        <div style="text-align: center; max-width: 800px; margin: 0 auto;">
                            <p style="font-size: 1.6rem; color: #777; line-height: 1.8;">
                                Baristas es una cafetería premium dedicada a ofrecer las mejores variedades de café del mundo.
                                Fundada en 2020, notre mission es proporcionar una experiencia única a nuestros clientes,
                                desde la selección de granos hasta la preparación final.
                            </p>
                        </div>
                    </div>
                </section>
            `;
            break;
        case 'blog':
            main.innerHTML = `
                <section class="main-content" style="padding: 4rem 0;">
                    <div class="container">
                        <h2 class="heading-1" style="margin-bottom: 3rem;">Nuestro Blog</h2>
                        <div class="container-blogs">
                            ${['blog-1.jpg', 'blog-2.jpg', 'blog-3.jpg'].map((img, i) => `
                                <div class="card-blog">
                                    <div class="container-img">
                                        <img src="img/${img}" alt="Blog ${i+1}">
                                    </div>
                                    <div class="content-blog">
                                        <h3>Artículo ${i+1}</h3>
                                        <p>Contenido del blog...</p>
                                        <span>Leer más</span>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </section>
            `;
            setupBlogLinks();
            break;
        case 'contact':
            main.innerHTML = `
                <section class="main-content" style="padding: 4rem 0;">
                    <div class="container">
                        <h2 class="heading-1" style="margin-bottom: 3rem;">Contacto</h2>
                        <div style="text-align: center;">
                            <p style="font-size: 1.6rem; color: #777;">Baristas Coffee Shop</p>
                            <p style="font-size: 1.6rem; color: #777;">Av. Libertador 1234, Caracas</p>
                            <p style="font-size: 1.6rem; color: #777;">+58 300 123 4567</p>
                        </div>
                    </div>
                </section>
            `;
            break;
        case 'product-detail':
            const productName = sessionStorage.getItem('viewProduct');
            const allProducts = [...productsData.featured, ...productsData.recent, ...productsData.bestSellers];
            const prod = allProducts.find(p => p.name === productName);
            if (prod) {
                main.innerHTML = `
                    <section class="main-content" style="padding: 4rem 0;">
                        <div class="container">
                            <button onclick="history.back()" style="margin-bottom: 2rem; padding: 1rem 2rem; background: #c7a17a; color: #fff; border: none; border-radius: 1rem; cursor: pointer;">← Volver</button>
                            <div style="display: flex; gap: 4rem; flex-wrap: wrap;">
                                <div style="flex: 1; min-width: 300px;">
                                    <img src="${prod.image}" alt="${prod.name}" style="width: 100%; border-radius: 2rem;">
                                </div>
                                <div style="flex: 1; min-width: 300px;">
                                    <h2 style="font-size: 3rem; margin-bottom: 1rem;">${prod.name}</h2>
                                    <div class="stars" style="margin-bottom: 1rem;">${generateStars(prod.stars)}</div>
                                    <p style="font-size: 2.5rem; color: #c7a17a; font-weight: 600;">$${prod.price.toFixed(2)}</p>
                                    <p style="font-size: 1.6rem; color: #777; margin-top: 1.5rem; line-height: 1.6;">${prod.description}</p>
                                    <button onclick="addToCart(prod)" style="margin-top: 2rem; padding: 1.5rem 3rem; background: #c7a17a; color: #fff; border: none; border-radius: 2rem; font-size: 1.4rem; cursor: pointer;">
                                        <i class="fa-solid fa-basket-shopping"></i> Agregar al carrito
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>
                `;
            }
            break;
    }
}

function openProductDetail(productName) {
    sessionStorage.setItem('viewProduct', productName);
    navigateTo('product-detail');
} {
    const menuBtn = document.querySelector('.navbar .fa-bars');
    const menu = document.querySelector('.menu');
    
    if (menuBtn) {
        menuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            menu.classList.toggle('active');
        });
    }
    
    document.querySelectorAll('.menu a').forEach(link => {
        link.addEventListener('click', () => {
            menu.classList.remove('active');
        });
    });
    
    document.addEventListener('click', (e) => {
        if (!menu.contains(e.target) && !menuBtn.contains(e.target)) {
            menu.classList.remove('active');
        }
    });
}

function setupSearch() {
    const searchForm = document.querySelector('.search-form');
    const searchInput = searchForm?.querySelector('input');
    
    if (searchForm) {
        searchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const query = searchInput.value.trim().toLowerCase();
            if (query) {
                searchProducts(query);
            }
        });
    }
    
    const searchBtn = document.querySelector('.btn-search');
    if (searchBtn) {
        searchBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const query = searchInput.value.trim().toLowerCase();
            if (query) {
                searchProducts(query);
            } else {
                searchInput.focus();
            }
        });
    }
}

function searchProducts(query) {
    const allProducts = [...productsData.featured, ...productsData.recent, ...productsData.bestSellers];
    const results = allProducts.filter(p => p.name.toLowerCase().includes(query));
    
    if (results.length > 0) {
        showNotification(`Se encontraron ${results.length} productos`);
        filterProducts('featured');
        document.querySelectorAll('.card-product').forEach(product => {
            const name = product.dataset.name;
            const found = results.some(r => r.name === name);
            product.style.display = found ? 'block' : 'none';
        });
    } else {
        showNotification('No se encontraron productos');
    }
}

function setupCategoryLinks() {
    document.querySelectorAll('.card-category span').forEach(link => {
        link.style.cursor = 'pointer';
        link.addEventListener('click', () => {
            const categoryName = link.parentElement.querySelector('p').textContent;
            showNotification(`Categoría: ${categoryName}`);
        });
    });
}

function setupBlogLinks() {
    document.querySelectorAll('.btn-read-more').forEach(btn => {
        btn.style.cursor = 'pointer';
        btn.addEventListener('click', () => {
            const blogTitle = btn.closest('.card-blog').querySelector('h3').textContent;
            showNotification(`Abriendo: ${blogTitle}`);
        });
    });
}

function setupSocialIcons() {
    document.querySelectorAll('.social-icons span').forEach(icon => {
        icon.style.cursor = 'pointer';
        icon.addEventListener('click', () => {
            const social = icon.classList[0];
            showNotification(`Compartiendo en ${social}`);
        });
    });
    
    document.querySelectorAll('.button-group-blog span').forEach(btn => {
        btn.style.cursor = 'pointer';
        btn.addEventListener('click', () => {
            const icon = btn.querySelector('i');
            if (icon.classList.contains('fa-magnifying-glass')) {
                showNotification('Expandiendo imagen');
            } else if (icon.classList.contains('fa-link')) {
                showNotification('Copiando enlace del blog');
            }
        });
    });
}

function setupFilters() {
    const filterBtns = document.querySelectorAll('.container-options span');
    
    filterBtns.forEach(btn => {
        btn.style.cursor = 'pointer';
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            const filterName = btn.textContent.trim();
            const filterMap = {
                'Destacados': 'featured',
                'Más recientes': 'recent',
                'Mejores Vendidos': 'bestSellers'
            };
            
            const activeFilter = filterMap[filterName] || 'featured';
            renderProducts(activeFilter);
        });
    });
    
    renderProducts('featured');
}

function generateStars(count) {
    let stars = '';
    for (let i = 0; i < 5; i++) {
        stars += i < count ? '<i class="fa-solid fa-star"></i>' : '<i class="fa-regular fa-star"></i>';
    }
    return stars;
}

function renderProducts(filter) {
    const container = document.querySelector('.top-products .container-products');
    if (!container) return;
    
    container.innerHTML = productsData[filter].map(product => `
        <div class="card-product" data-name="${product.name}">
            <div class="container-img">
                <img src="${product.image}" alt="${product.name}" />
                ${product.discount ? `<span class="discount">${product.discount}</span>` : ''}
                <div class="button-group">
                    <span class="view-btn"><i class="fa-regular fa-eye"></i></span>
                    <span class="wishlist-btn"><i class="fa-regular fa-heart"></i></span>
                    <span class="compare-btn"><i class="fa-solid fa-code-compare"></i></span>
                </div>
            </div>
            <div class="content-card-product">
                <div class="stars">${generateStars(product.stars)}</div>
                <h3>${product.name}</h3>
                <span class="add-cart"><i class="fa-solid fa-basket-shopping"></i></span>
                <p class="price">$${product.price.toFixed(2)}${product.oldPrice ? ` <span>$${product.oldPrice.toFixed(2)}</span>` : ''}</p>
            </div>
        </div>
    `).join('');
    
    setupProductActions();
}

function setupProductActions() {
    document.querySelectorAll('.card-product').forEach(product => {
        const name = product.dataset.name;
        const allProducts = [...productsData.featured, ...productsData.recent, ...productsData.bestSellers];
        const productData = allProducts.find(p => p.name === name);
        
        if (!productData) return;
        
        product.querySelector('.view-btn').addEventListener('click', () => {
            openProductModal(productData);
        });
        
        product.querySelector('h3').addEventListener('click', () => {
            openProductModal(productData);
        });
        
        const wishlistBtn = product.querySelector('.wishlist-btn');
        if (wishlist.includes(name)) {
            wishlistBtn.querySelector('i').classList.remove('fa-regular');
            wishlistBtn.querySelector('i').classList.add('fa-solid');
        }
        
        wishlistBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleWishlist(productData);
        });
        
        product.querySelector('.add-cart').addEventListener('click', () => {
            addToCart(productData);
        });
        
        product.querySelector('.compare-btn').addEventListener('click', () => {
            showNotification('Producto agregado a comparar');
        });
    });
}

function openProductModal(product) {
    const existingModal = document.querySelector('.product-modal');
    if (existingModal) existingModal.remove();
    
    const modal = document.createElement('div');
    modal.className = 'product-modal';
    modal.innerHTML = `
        <div class="product-modal-content">
            <button class="close-product">×</button>
            <div class="product-modal-body">
                <div class="product-modal-image">
                    <img src="${product.image}" alt="${product.name}">
                    ${product.discount ? `<span class="discount">${product.discount}</span>` : ''}
                </div>
                <div class="product-modal-info">
                    <h2>${product.name}</h2>
                    <div class="stars">${generateStars(product.stars)}</div>
                    <p class="product-modal-price">$${product.price.toFixed(2)}${product.oldPrice ? ` <span>$${product.oldPrice.toFixed(2)}</span>` : ''}</p>
                    <p class="product-modal-description">${product.description}</p>
                    <div class="product-modal-actions">
                        <button class="add-to-cart-btn"><i class="fa-solid fa-basket-shopping"></i> Agregar al carrito</button>
                        <button class="add-to-wishlist-btn"><i class="${wishlist.includes(product.name) ? 'fa-solid' : 'fa-regular'} fa-heart"></i></button>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    modal.querySelector('.close-product').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });
    
    modal.querySelector('.add-to-cart-btn').addEventListener('click', () => {
        addToCart(product);
        modal.remove();
    });
    
    const wishlistBtn = modal.querySelector('.add-to-wishlist-btn');
    wishlistBtn.addEventListener('click', () => {
        toggleWishlist(product);
        wishlistBtn.innerHTML = `<i class="${wishlist.includes(product.name) ? 'fa-solid' : 'fa-regular'} fa-heart"></i>`;
    });
}

function addToCart(product) {
    const existingItem = cart.find(item => item.name === product.name);
    if (existingItem) {
        existingItem.quantity++;
    } else {
        cart.push({ name: product.name, price: product.price, image: product.image, quantity: 1 });
    }
    saveCart();
    updateCartUI();
    showNotification(`${product.name} agregado al carrito`);
}

function removeFromCart(productName) {
    cart = cart.filter(item => item.name !== productName);
    saveCart();
    updateCartUI();
    renderCart();
}

function updateCartQuantity(productName, change) {
    const item = cart.find(i => i.name === productName);
    if (item) {
        item.quantity += change;
        if (item.quantity <= 0) {
            removeFromCart(productName);
        } else {
            saveCart();
            renderCart();
        }
    }
}

function saveCart() {
    localStorage.setItem('cart', JSON.stringify(cart));
}

function getCartTotal() {
    return cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
}

function updateCartUI() {
    const cartCount = document.querySelector('.content-shopping-cart .number');
    if (cartCount) {
        const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
        cartCount.textContent = `(${totalItems})`;
    }
}

function renderCart() {
    let cartContent = '';
    if (cart.length === 0) {
        cartContent = '<p style="padding:2rem;text-align:center;color:#777;">Tu carrito está vacío</p>';
    } else {
        cartContent = cart.map(item => `
            <div class="cart-item">
                <img src="${item.image}" alt="${item.name}">
                <div class="cart-item-info">
                    <h4>${item.name}</h4>
                    <p>$${item.price.toFixed(2)} x ${item.quantity}</p>
                </div>
                <div class="cart-item-actions">
                    <button onclick="updateCartQuantity('${item.name}', 1)">+</button>
                    <span>${item.quantity}</span>
                    <button onclick="updateCartQuantity('${item.name}', -1)">-</button>
                    <button onclick="removeFromCart('${item.name}')" class="remove-btn">×</button>
                </div>
            </div>
        `).join('');
        cartContent += `
            <div class="cart-total">
                <h3>Total: $${getCartTotal().toFixed(2)}</h3>
                <button class="checkout-btn">Finalizar compra</button>
            </div>
        `;
    }
    
    const existingModal = document.querySelector('.cart-modal');
    if (existingModal) existingModal.remove();
    
    const modal = document.createElement('div');
    modal.className = 'cart-modal';
    modal.innerHTML = `
        <div class="cart-modal-content">
            <div class="cart-modal-header">
                <h2>Carrito de Compras</h2>
                <button class="close-cart">×</button>
            </div>
            <div class="cart-modal-body">${cartContent}</div>
        </div>
    `;
    document.body.appendChild(modal);
    
    modal.querySelector('.close-cart').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });
    
    const checkoutBtn = modal.querySelector('.checkout-btn');
    if (checkoutBtn) {
        checkoutBtn.addEventListener('click', () => {
            if (cart.length === 0) {
                showNotification('Tu carrito está vacío');
                return;
            }
            if (!isLoggedIn) {
                showNotification('Por favor inicia sesión primero');
                modal.remove();
                openAuthModal();
                return;
            }
            alert(`Total a pagar: $${getCartTotal().toFixed(2)}\n¡Gracias por tu compra, ${currentUser}!`);
            cart = [];
            saveCart();
            updateCartUI();
            modal.remove();
        });
    }
}

function setupUserIcons() {
    const userIcon = document.querySelector('.container-user .fa-user');
    const cartIcon = document.querySelector('.container-user .fa-basket-shopping');
    
    if (userIcon) {
        userIcon.addEventListener('click', (e) => {
            e.stopPropagation();
            openAuthModal();
        });
    }
    
    if (cartIcon) {
        cartIcon.addEventListener('click', (e) => {
            e.stopPropagation();
            renderCart();
        });
    }
}

function setupAuthModal() {
    const userIcon = document.querySelector('.container-user .fa-user');
    if (userIcon) {
        userIcon.style.cursor = 'pointer';
    }
}

function openAuthModal() {
    const existingModal = document.querySelector('.auth-modal');
    if (existingModal) existingModal.remove();
    
    const modal = document.createElement('div');
    modal.className = 'auth-modal';
    modal.innerHTML = `
        <div class="auth-modal-content">
            <button class="close-auth">×</button>
            <div class="auth-tabs">
                <button class="active" data-tab="login">Iniciar Sesión</button>
                <button data-tab="register">Registrarse</button>
            </div>
            <form class="login-form">
                <input type="email" placeholder="Correo electrónico" required>
                <input type="password" placeholder="Contraseña" required>
                <button type="submit">Entrar</button>
            </form>
            <form class="register-form" style="display:none;">
                <input type="text" placeholder="Nombre completo" required>
                <input type="email" placeholder="Correo electrónico" required>
                <input type="password" placeholder="Contraseña" required>
                <button type="submit">Crear cuenta</button>
            </form>
        </div>
    `;
    document.body.appendChild(modal);
    
    modal.querySelector('.close-auth').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });
    
    modal.querySelectorAll('.auth-tabs button').forEach(tab => {
        tab.addEventListener('click', () => {
            modal.querySelectorAll('.auth-tabs button').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            
            if (tab.dataset.tab === 'login') {
                modal.querySelector('.login-form').style.display = 'flex';
                modal.querySelector('.register-form').style.display = 'none';
            } else {
                modal.querySelector('.login-form').style.display = 'none';
                modal.querySelector('.register-form').style.display = 'flex';
            }
        });
    });
    
    modal.querySelector('.login-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = modal.querySelector('.login-form input[type="email"]').value;
        const password = modal.querySelector('.login-form input[type="password"]').value;
        
        if (email && password) {
            isLoggedIn = true;
            currentUser = email.split('@')[0];
            updateUserUI();
            showNotification(`Sesión iniciada como ${currentUser}`);
            modal.remove();
        }
    });
    
    modal.querySelector('.register-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = modal.querySelector('.register-form input[type="text"]').value;
        const email = modal.querySelector('.register-form input[type="email"]').value;
        
        if (name && email) {
            isLoggedIn = true;
            currentUser = name;
            updateUserUI();
            showNotification(`Cuenta creada: ${name}`);
            modal.remove();
        }
    });
}

function updateUserUI() {
    const userIcon = document.querySelector('.container-user .fa-user');
    const userContainer = document.querySelector('.container-user');

    if (userIcon && userContainer) {
        if (isLoggedIn) {
            userIcon.classList.remove('fa-regular');
            userIcon.classList.add('fa-solid');
            userIcon.title = `Logged in as ${currentUser}`;

            let userNameEl = userContainer.querySelector('.user-name');
            if (!userNameEl) {
                userNameEl = document.createElement('span');
                userNameEl.className = 'user-name';
                userIcon.after(userNameEl);
            }
            userNameEl.textContent = currentUser;
            userNameEl.style.cssText = 'margin-left: 1rem; font-size: 1.4rem; color: var(--primary-color); font-weight: 600;';

            let logoutBtn = userContainer.querySelector('.logout-btn');
            if (!logoutBtn) {
                logoutBtn = document.createElement('button');
                logoutBtn.className = 'logout-btn';
                logoutBtn.textContent = 'Cerrar sesión';
                logoutBtn.style.cssText = 'margin-left: 1rem; padding: 0.5rem 1rem; background: #151515; color: #fff; border: none; border-radius: 1rem; cursor: pointer; font-size: 1.2rem;';
                logoutBtn.addEventListener('click', logout);
                userContainer.appendChild(logoutBtn);
            }
        } else {
            userIcon.classList.remove('fa-solid');
            userIcon.classList.add('fa-regular');
            userIcon.title = 'Iniciar sesión';

            const userNameEl = userContainer.querySelector('.user-name');
            if (userNameEl) userNameEl.remove();
            const logoutBtn = userContainer.querySelector('.logout-btn');
            if (logoutBtn) logoutBtn.remove();
        }
    }
}

function logout() {
    isLoggedIn = false;
    currentUser = null;
    updateUserUI();
    showNotification('Sesión cerrada');
}

function toggleWishlist(product) {
    const index = wishlist.indexOf(product.name);
    if (index > -1) {
        wishlist.splice(index, 1);
        showNotification(`${product.name} eliminado de favoritos`);
    } else {
        wishlist.push(product.name);
        showNotification(`${product.name} agregado a favoritos`);
    }
    localStorage.setItem('wishlist', JSON.stringify(wishlist));
    
    document.querySelectorAll('.wishlist-btn').forEach(btn => {
        const card = btn.closest('.card-product');
        if (card && card.dataset.name === product.name) {
            btn.querySelector('i').classList.remove('fa-regular', 'fa-solid');
            btn.querySelector('i').classList.add(wishlist.includes(product.name) ? 'fa-solid' : 'fa-regular');
        }
    });
}

function setupNewsletter() {
    const newsletterBtn = document.querySelector('.newsletter button');
    const newsletterInput = document.querySelector('.newsletter input');
    
    if (newsletterBtn && newsletterInput) {
        newsletterBtn.style.cursor = 'pointer';
        newsletterBtn.addEventListener('click', () => {
            const email = newsletterInput.value;
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            
            if (emailRegex.test(email)) {
                showNotification('¡Suscrito exitosamente!');
                newsletterInput.value = '';
            } else {
                showNotification('Por favor ingresa un email válido');
            }
        });
    }
}

function showNotification(message) {
    const existing = document.querySelector('.notification');
    if (existing) existing.remove();
    
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.classList.add('fade-out');
        setTimeout(() => notification.remove(), 300);
    }, 2000);
}

document.addEventListener('DOMContentLoaded', init);

const style = document.createElement('style');
style.textContent = `
    .notification {
        position: fixed;
        bottom: 20px;
        right: 20px;
        background-color: #151515;
        color: #fff;
        padding: 1.5rem 3rem;
        border-radius: 1rem;
        font-size: 1.4rem;
        z-index: 10000;
        animation: slideIn 0.3s ease;
    }
    
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    .notification.fade-out {
        animation: fadeOut 0.3s ease forwards;
    }
    
    @keyframes fadeOut {
        to { opacity: 0; transform: translateX(100%); }
    }
    
    .cart-modal, .wishlist-modal, .product-modal, .auth-modal {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: rgba(0,0,0,0.5);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 9999;
    }
    
    .cart-modal-content, .wishlist-modal-content, .product-modal-content, .auth-modal-content {
        background: #fff;
        border-radius: 2rem;
        padding: 2rem;
        max-width: 500px;
        width: 90%;
        max-height: 80vh;
        overflow-y: auto;
        position: relative;
    }
    
    .product-modal-content {
        max-width: 800px;
    }
    
    .cart-modal-header, .wishlist-modal-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 2rem;
        padding-bottom: 1rem;
        border-bottom: 1px solid #eee;
    }
    
    .cart-modal-header h2, .wishlist-modal-header h2 {
        font-size: 2rem;
        font-weight: 600;
    }
    
    .close-cart, .close-wishlist, .close-product, .close-auth {
        background: none;
        border: none;
        font-size: 3rem;
        cursor: pointer;
        color: #777;
        position: absolute;
        top: 1rem;
        right: 1.5rem;
    }
    
    .close-cart:hover, .close-wishlist:hover, .close-product:hover, .close-auth:hover {
        color: #151515;
    }
    
    .cart-item {
        display: flex;
        align-items: center;
        gap: 1.5rem;
        padding: 1rem 0;
        border-bottom: 1px solid #eee;
    }
    
    .cart-item img {
        width: 60px;
        height: 60px;
        object-fit: cover;
        border-radius: 1rem;
    }
    
    .cart-item-info {
        flex: 1;
    }
    
    .cart-item-info h4 {
        font-size: 1.4rem;
        margin-bottom: 0.5rem;
    }
    
    .cart-item-info p {
        color: #777;
        font-size: 1.2rem;
    }
    
    .cart-item-actions {
        display: flex;
        align-items: center;
        gap: 0.5rem;
    }
    
    .cart-item-actions button {
        border: 1px solid #ddd;
        background: none;
        width: 2.5rem;
        height: 2.5rem;
        border-radius: 0.5rem;
        cursor: pointer;
        font-size: 1.4rem;
    }
    
    .cart-item-actions .remove-btn {
        color: #e74c3c;
        border-color: #e74c3c;
    }
    
    .cart-total {
        margin-top: 2rem;
        text-align: center;
    }
    
    .cart-total h3 {
        font-size: 2rem;
        margin-bottom: 1rem;
    }
    
    .checkout-btn {
        background-color: #c7a17a;
        color: #fff;
        border: none;
        padding: 1rem 3rem;
        border-radius: 2rem;
        font-size: 1.4rem;
        cursor: pointer;
        text-transform: uppercase;
    }
    
    .checkout-btn:hover {
        background-color: #151515;
    }
    
    .product-modal-body {
        display: flex;
        gap: 3rem;
        padding-top: 2rem;
    }
    
    .product-modal-image {
        flex: 1;
        position: relative;
    }
    
    .product-modal-image img {
        width: 100%;
        border-radius: 1.5rem;
    }
    
    .product-modal-info {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }
    
    .product-modal-info h2 {
        font-size: 2.5rem;
        font-weight: 600;
    }
    
    .product-modal-info .stars {
        display: flex;
        gap: 0.5rem;
    }
    
    .product-modal-info .stars i {
        color: #c7a17a;
        font-size: 1.5rem;
    }
    
    .product-modal-price {
        font-size: 2rem;
        font-weight: 600;
        color: #c7a17a;
    }
    
    .product-modal-price span {
        text-decoration: line-through;
        color: #777;
        font-size: 1.5rem;
        margin-left: 1rem;
    }
    
    .product-modal-description {
        color: #777;
        font-size: 1.4rem;
        line-height: 1.6;
    }
    
    .product-modal-actions {
        display: flex;
        gap: 1rem;
        margin-top: 2rem;
    }
    
    .add-to-cart-btn {
        flex: 1;
        background-color: #c7a17a;
        color: #fff;
        border: none;
        padding: 1.5rem 2rem;
        border-radius: 2rem;
        font-size: 1.4rem;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1rem;
    }
    
    .add-to-cart-btn:hover {
        background-color: #151515;
    }
    
    .add-to-wishlist-btn {
        width: 5rem;
        height: 5rem;
        border: 2px solid #c7a17a;
        background: none;
        border-radius: 50%;
        cursor: pointer;
        font-size: 1.8rem;
        color: #c7a17a;
    }
    
    .add-to-wishlist-btn:hover {
        background-color: #c7a17a;
        color: #fff;
    }
    
    .auth-tabs {
        display: flex;
        gap: 1rem;
        margin-bottom: 2rem;
    }
    
    .auth-tabs button {
        flex: 1;
        padding: 1rem;
        border: none;
        background: #eee;
        cursor: pointer;
        font-size: 1.4rem;
        border-radius: 1rem;
    }
    
    .auth-tabs button.active {
        background: #c7a17a;
        color: #fff;
    }
    
    .login-form, .register-form {
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
    }
    
    .login-form input, .register-form input {
        padding: 1.2rem 1.5rem;
        border: 1px solid #ddd;
        border-radius: 1rem;
        font-size: 1.4rem;
        font-family: inherit;
    }
    
    .login-form button, .register-form button {
        padding: 1.2rem;
        background: #c7a17a;
        color: #fff;
        border: none;
        border-radius: 2rem;
        font-size: 1.4rem;
        cursor: pointer;
        text-transform: uppercase;
    }
    
    .login-form button:hover, .register-form button:hover {
        background: #151515;
    }
    
    @media (max-width: 768px) {
        .product-modal-body {
            flex-direction: column;
        }
        
        .cart-item {
            flex-wrap: wrap;
        }
        
        .cart-item-actions {
            margin-top: 1rem;
        }
        
        .menu.active {
            display: flex;
            flex-direction: column;
            position: absolute;
            top: 100%;
            left: 0;
            width: 100%;
            background-color: #c7a17a;
            padding: 2rem;
            gap: 1.5rem;
            z-index: 100;
        }
        
        .menu.active li {
            text-align: center;
        }
        
        .menu.active a {
            color: #fff;
            font-size: 1.6rem;
        }
    }
`;
document.head.appendChild(style);