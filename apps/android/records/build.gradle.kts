plugins {
    alias(libs.plugins.android.library)
}

android {
    namespace = "app.inclusion.records"
    compileSdk = 37
    defaultConfig { minSdk = 28 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    api(project(":domain"))
    implementation(libs.health.connect)
    implementation(libs.kotlinx.coroutines.core)
}
